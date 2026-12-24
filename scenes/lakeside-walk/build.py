# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Puts the lakeside walk together: the finished pictures and colors in data/, the program in cart/ and the music become a 4 MB cartridge.

    GBDK=/path/to/gbdk python3 build.py walk.gbc

HOUR=0..255 is the hour the day starts with. MEASURE=1 builds a version that counts late pictures and late colors in spare registers.

How the 256 banks of 16 KB are used:
    0        program
    1        tables and music. From 0x6800: the tiles of the title
    2        7 of the title's 11 pictures. The other 4 stand in 255 from 0x5800
    3        how the light comes up in the first 48 refreshes: 12 times the colors of the hour, darker, then the trunk's
    4-24     background colors for every hour, 1,216 bytes each
    25-29    how bright leaves and grass are, 608 bytes for every second hour
    30-36    the far shore in the trunk's shadow, one set for each part of the day. From 0x7000: how free the sun is of the far trees
    37-244   the far shore in the light, 64 places for each of the 13 parts of the day
    245-248  what a step of light becomes when a far tree covers part of the sun
    249-255  the light of the row of sky under the leaves"""
import hashlib, os, shutil, subprocess, sys
import numpy as np
os.chdir(os.path.dirname(os.path.abspath(__file__)))

# the sprites' pictures (trunk, foot, leaves, geese, sun) are the ones of the lakeside for the live light
source = open('src/build.py').read()
drawn = dict(np=np)
exec(source[source.index('# ---- sprites'):source.index('# ---- background')], drawn)
trunk, foot, geese, dots, disc, pair, entry = [drawn[name] for name in ('trunk', 'foot', 'geese', 'dots', 'disc', 'pair', 'entry')]

BANK = 0x4000
COLOR, LIGHT, SHADE, OPENED, LIT, MAPS, SKY = 4, 25, 30, 30, 37, 245, 249
TITLE, RISE = 2, 3
HIDDEN = (82, 83, 84, 128, 129, 130)            # the hours when the sun hides for a moment
PLACES, SETS_OF_FOUR = 64, 23                   # places along the shore, times the far shore's colors change on the way down
rom = np.zeros(256 * BANK, np.uint8)
near = dict(np.load('data/near.npz'))
sky = dict(np.load('data/sky.npz'))
far = [dict(np.load(f'data/far-{g}.npz')) for g in range(13)]
far_hidden = np.load('data/far-hidden.npz')['colors']
first_hour, last_hour = [int(f['hours'][0]) for f in far], [int(f['hours'][1]) for f in far]


def put(at, data):
    """Writes into a place that is still empty."""
    data = np.frombuffer(data, np.uint8) if isinstance(data, bytes) else np.asarray(data, np.uint8).reshape(-1)
    assert not rom[at:at + len(data)].any(), hex(at)
    rom[at:at + len(data)] = data


def words(a):
    return np.asarray(a).astype('<u2').tobytes()


def pack(c):
    """red, green, blue of 0 to 31 in the last axis -> the console's 16-bit colors"""
    c = c.astype(np.uint16)
    return c[..., 0] | c[..., 1] << 5 | c[..., 2] << 10


def tile(t):
    """8 x 8 numbers of 0 to 3 -> 16 bytes"""
    return np.stack([np.packbits(t & 1, axis=1)[:, 0], np.packbits(t >> 1, axis=1)[:, 0]], 1).tobytes()


def columns(picture, n=21):
    """The far shore is copied column by column, 11 tiles from the top down."""
    return b''.join(tile(picture[r * 8:r * 8 + 8, c * 8:c * 8 + 8]) for c in range(n) for r in range(11))


# ---- the far shore, lines 24 to 111
# Neighboring parts of the day share the hour at their border, each with its own colors. So the colors of an hour stand at hour + part of the day.
records = 256 + len(far) - 1 + len(HIDDEN)
colors = np.zeros((records, 37, 16), np.uint16)
color_at = [((COLOR + z // 13) * BANK + z % 13 * 1216) if z < 273 else 36 * BANK + 0x3000 for z in range(records)]
part_of = [0] * 256
for g, f in enumerate(far):
    for h in range(first_hour[g], last_hour[g] + 1):
        part_of[h] = g
        colors[h + g, 6:6 + SETS_OF_FOUR] = pack(f['colors'][h - first_hour[g]]).reshape(SETS_OF_FOUR, 16)
    for place in range(PLACES):
        bank, k = (LIT + g * 16 + place // 4) * BANK, place % 4
        put(bank + k * 3696, columns(f['dots'][place]))
        put(bank + 14784 + k * 231, f['palettes'][place].T)
    # in the shadow the whole shore is one picture of 32 columns, fitted as two overlapping halves
    shore = np.concatenate([f['dots'][64], f['dots'][65][:, 80:]], 1)
    palettes = np.concatenate([f['palettes'][64], f['palettes'][65][:, 10:]], 1)
    at = (SHADE + g // 2) * BANK + (g & 1) * 5984
    put(at, columns(shore, 32))
    put(at + 5632, palettes.T)
for i in range(len(HIDDEN)):
    colors[256 + len(far) - 1 + i, 6:6 + SETS_OF_FOUR] = pack(far_hidden[i]).reshape(SETS_OF_FOUR, 16)


# ---- the colors of every hour: crowns, far shore, ground, and at the end the sprites
def store(z, near_colors, hour, line16, line20):
    c = colors[z]
    keep = [0, 1, 2, 3, 4, *range(29, 37)]
    c[keep] = near_colors[keep]
    c[5] = pack(line16).reshape(-1)
    c[6, 8:] = pack(line20).reshape(-1)
    c[7] = np.roll(c[7], 2)                     # the last two of these are written one line early
    put(color_at[z], words(c)[:1184] + words(near['sprites'][hour]))


for g in range(len(far)):
    for h in range(first_hour[g], last_hour[g] + 1):
        store(h + g, near['colors'][h], h, sky['c16'][h], sky['c20'][h])
for i, h in enumerate(HIDDEN):
    store(256 + len(far) - 1 + i, near['hidden'][i], h, sky['c16_hidden'][i], sky['c20_hidden'][i])

# ---- how bright leaves and grass are
STEP = np.array([0, 4, 1, 5, 2, 6, 3, 7], np.uint8)     # a step of light -> its palette
MAP_OF_ROW = np.array([0xC0] * 3 + [0xC8] + [0xD0, 0xD8] * 3 + [0xD0], np.uint8)[:, None]   # the row's table in high memory
opened = np.load('data/opened.npz')['opened']
for n in range(128):
    h = n * 2
    steps = np.pad(near['light'][h], ((0, 0), (4, 4)), 'edge')      # one for every 4 dots, and 16 dots more on both sides
    put((LIGHT + n // 26) * BANK + n % 26 * 608, (STEP[steps] + MAP_OF_ROW).tobytes() + words(near['trunk'][h]))
    put((OPENED + n // 32) * BANK + 0x3000 + n % 32 * 128, opened[h])
    put((MAPS + n // 32) * BANK + n % 32 * 512, near['open_maps'][h])
for n in range(64):
    put((SKY + n // 10) * BANK + n % 10 * 1536, np.pad(sky['pal'][n], ((0, 0), (1, 1)), 'edge'))

# ---- the title, and how the light comes up after it: red first, blue last
START_HOUR, RISE_STEPS = int(os.environ.get('HOUR', 0)), 12
title_looks = np.fromfile('../title/baked/walk.looks', np.uint8).reshape(11, 2336)
put(TITLE * BANK, title_looks[:7])
put(255 * BANK + 0x1800, title_looks[7:])
for i in range(RISE_STEPS):
    h = START_HOUR + (4 * i + 1) * (65536 * 510 // 5376) // 65536
    assert part_of[h] == part_of[START_HOUR]
    def dim(c, ahead=0):
        share = (min(i + 1 + ahead, RISE_STEPS + 1) / (RISE_STEPS + 1)) ** np.array([.8, 1, 1.25])
        c = np.asarray(c).astype(int)
        return pack((np.stack([c & 31, c >> 5 & 31, c >> 10 & 31], -1) * share).round())
    of_sprites = near['sprites'][h]             # the sun glows first: its colors reach the screen up to 7 refreshes late, and a disc darker than the sky looks like an eclipse
    put(RISE * BANK + i * 1216, words(dim(colors[h + part_of[h]]))[:1184] + words(dim(of_sprites[:2], 4)) + words(dim(of_sprites[2:5])) + words(dim(of_sprites[5:], 4)))
    put(RISE * BANK + RISE_STEPS * 1216 + i * 80, words(dim(near['trunk'][h // 2 * 2])))

# ---- tiles of crowns and ground
near_picture = np.vstack([near['crowns'], near['ground']])
left_over = [(0, i) for i in range(121, 128)] + [(1, i) for i in range(110, 128)]   # what the first half of the far shore leaves free
free = [(bank, i) for bank in (0, 1) for i in range(128, 240)]
video, seen = {}, {}
near_map, near_att = np.zeros((11, 32), int), np.zeros((11, 32), int)
for r in range(7):                              # 3 rows of crowns, 4 rows of ground
    if r == 3:                                  # only the ground may use what the far shore leaves free
        free, seen = left_over + free, {}
    for c in range(32):
        t = near_picture[r * 8:r * 8 + 8, c * 8:c * 8 + 8]
        for flip, v in ((0, t), (0x20, t[:, ::-1]), (0x40, t[::-1]), (0x60, t[::-1, ::-1])):
            if r > 2 and flip & 0x40:           # a strip of ground shows only its own half of a tile
                continue
            if v.tobytes() in seen:
                bank, i = seen[v.tobytes()]
                break
        else:
            flip = 0
            bank, i = free.pop(0)
            seen[t.tobytes()] = (bank, i)
            video[bank, i, 'background'] = tile(t)
        for row in ([r] if r < 3 else [3 + (r - 3) * 2, 4 + (r - 3) * 2]):
            near_map[row, c], near_att[row, c] = i, flip | bank << 3
ROW_MAP = [0x9800, 0x9820, 0x9840] + [(0x9C00 if k & 1 else 0x9800) + (14 + k // 2) * 32 for k in range(8)]

# ---- sprites: pairs of tiles in what is left
pairs = [(0, 122), (0, 124), (0, 126)] + [(1, i) for i in range(110, 128, 2)] + [(b, i) for b, i in free if i % 2 == 0 and (b, i + 1) in free]


def sprites(picture):
    """A picture as 8 x 16 sprites, column by column -> tile and bank bit of each."""
    out = []
    for x in range(0, picture.shape[1], 8):
        for y in range(0, picture.shape[0], 16):
            bank, i = pairs.pop(0)
            for k in (0, 1):
                video[bank, i + k, 'sprite'] = tile(picture[y + 8 * k:y + 8 * k + 8, x:x + 8].astype(np.uint8))
            out.append((i, bank << 3))
    return out


TRUNK, FOOT = sprites(trunk()), sprites(foot())
LEAF = sprites(np.hstack([dots(['.11', '111', '1']), dots(['11', '.111'])]))
GEESE = sprites(np.hstack([geese(True), geese(False)]))
FLY_A, FLY_B, STAR, STAR_BIG = [sprites(dots(d))[0] for d in (['1'], ['22', '22'], ['3'], ['33', '33'])]
TRUNK_PALETTE = [1, 3, 4, 6, 7]                 # the trunk has its own colors for every 32 lines
SUN_TILE = 240                                  # drawn anew when the sun moves, so it isn't stored


def trunk_shape(turned):
    flip, out = 0x20 if turned else 0, []
    for y in range(8):
        for x in (0, 1):
            i, bank = TRUNK[(1 - x if turned else x) * 4 + y % 4]
            out += [y * 16 + 16, x * 8 + 8, i, bank | flip | TRUNK_PALETTE[y // 2]]
    for k in range(4):
        i, bank = FOOT[3 - k if turned else k]
        out += [128 + 16, k * 8, i, bank | flip | TRUNK_PALETTE[4]]
    return out + [255]


def two_shapes(shape):
    half = len(shape) // 2
    return shape[:half] + [255] + shape[half:] + [255]


def disc_shape(cols):                           # the sun or the moon, then its picture in the water. both behind the trees
    return two_shapes([v for att in (0x80, 0x88) for i in cols for k in (0, 1) for v in entry(i * 8, k * 16, SUN_TILE + i * 4 + k * 2, att)])


geese_shape = two_shapes([v for wing in (0, 2) for k in (0, 1) for v in entry(k * 8, 0, GEESE[wing + k][0], GEESE[wing + k][1] | 1)])

# ---- all of these tiles in runs, for the start
runs, near_tiles = [], b''
address = lambda i, kind: 0x8000 + i * 16 if kind == 'sprite' or i > 127 else 0x9000 + i * 16
for (bank, i, kind), v in sorted(video.items(), key=lambda q: (q[0][0], address(*q[0][1:]))):
    to = address(i, kind)
    if runs and runs[-1][0] == bank and runs[-1][1] + runs[-1][3] == to:
        runs[-1][3] += 16
    else:
        runs.append([bank, to, len(near_tiles), 16])
    near_tiles += v

# ---- what happens on which line. The kinds are explained in the interrupt in main.c
events = [(4 * b - 1, 2) for b in range(1, 6)] + [(22, 6), (27, 3)] + [(4 * b - 1, 0) for b in range(8, 20)]
events += [e for b in range(20, 28) for e in ((4 * b - 1, 0), (4 * b + 1, 1))]
events += [(111, 3)] + [(4 * b - 2, 4) for b in range(29, 36)] + [(144, 5)]
assert len(events) == 44
event_line, event_kind = [e[0] for e in events] + [3, 3], [e[1] for e in events] + [5]
event_lcdc = [0x87] * 35 + [0x8F if k & 1 else 0x87 for k in range(8)] + [0x87, 0x87]

# ---- fireflies and stars
fly_colors = []
for k in (1, 1, .92, .8):
    v = round(27 * k) | round(31 * k) << 5 | round(9 * k) << 10
    fly_colors += [v & 255, v >> 8]
STARS = [(14, 30), (36, 38), (62, 27), (88, 33), (108, 42), (131, 28), (149, 36), (74, 45)]
star_open = [sum(1 << i for i, (x, y) in enumerate(STARS) if near['sky'][y, (np.arange(-1, 5) + x + 4 * place) & 255].all()) for place in range(PLACES)]
star_on = [255] * 32                            # each one goes out for a moment
for i in range(8):
    star_on[-i * 10 % 32] &= ~(1 << i)

# ---- the tables as C
tables = [
    ('group_of', part_of), ('group_first', first_hour), ('group_last', last_hour), ('sun_top', near['sun_top']),
    ('hour_bank', [a // BANK for a in color_at]), ('hour_at', [BANK + a % BANK for a in color_at], 'uint16_t'),
    ('near_map', near_map.reshape(-1)), ('base_att', near_att.reshape(-1)), ('ROW_MAP', ROW_MAP, 'uint16_t'), ('ROW48', range(0, 528, 48), 'uint16_t'),
    ('STARS', [v for x, y in STARS for v in (y + 16, x + 8)]), ('STAR_OPEN', star_open), ('STAR_ON', star_on),
    ('shape_trunk', trunk_shape(0)), ('shape_trunk2', trunk_shape(1)), ('shape_geese', geese_shape),
    ('shape_sun', disc_shape(range(4))), ('shape_moon', disc_shape((1, 2))), ('discs', pair(disc(12), disc(5)) + pair(disc(6), [0] * 128)),
    ('fly_colors', fly_colors), ('event_line', event_line), ('event_kind', event_kind), ('event_lcdc', event_lcdc),
    ('TRUNK_PIECE', [TRUNK_PALETTE.index(k) if k in TRUNK_PALETTE else 0 for k in range(8)]), ('near_tiles', near_tiles)]
code, header = '#pragma bank 1\n#include "data.h"\n', '''#include <stdint.h>
typedef struct { uint8_t vbk; uint16_t to, from, bytes; } tile_run_t;
typedef struct { uint8_t to_lo, to_hi, from_lo, from_hi; } row_t;
extern const row_t ROW_COPY[];
extern const tile_run_t tile_runs[];
'''
for name, values, *kind in tables:
    kind = kind[0] if kind else 'uint8_t'
    code += f'const {kind} {name}[{len(values)}] = {{{",".join(str(int(v)) for v in values)}}};\n'
    header += f'extern const {kind} {name}[];\n'
rows = ','.join('{%d,%d,%d,%d}' % (to & 255, to >> 8, 32 * r & 255, 0xC8 + (32 * r >> 8)) for r, to in enumerate(ROW_MAP))
code += f'const row_t ROW_COPY[11] = {{{rows}}};\n'
code += f'const tile_run_t tile_runs[{len(runs)}] = {{{",".join("{%d,%d,%d,%d}" % tuple(r) for r in runs)}}};\n'
constants = dict(GROUPS=len(far), COLOR_BANK=COLOR, LIGHT_BANK=LIGHT, SHADE_BANK=SHADE, SHADE_AT=0x4000, LIT_BANK=LIT, OPEN_BANK=OPENED, MAP_BANK=MAPS,
                 SKY_BANK=SKY, TILE_RUNS=len(runs), START_HOUR=START_HOUR, RISE_BANK=RISE, RISE_END=RISE_STEPS * 4, SUN_HI=(0x8000 + SUN_TILE * 16) >> 8, SUN_LO=(SUN_TILE * 16) & 255)
for name, (i, bank), palette in (('LEAF', LEAF[0], 5), ('LEAF2', LEAF[1], 5), ('FLYA', FLY_A, 2), ('FLYB', FLY_B, 2), ('STAR', STAR, 2), ('STARB', STAR_BIG, 2)):
    constants['T_' + name], constants['A_' + name] = i, bank | palette
header += ''.join(f'#define {name} {value}\n' for name, value in constants.items())

# ---- the program
shutil.rmtree('build', ignore_errors=True)
shutil.copytree('cart', 'build')
shutil.copy('src/sound.h', 'build')
for name in ('title.c', 'title.h', 'title.s'):
    shutil.copy('../title/' + name, 'build')
open('build/title_at.h', 'w').write(subprocess.run([sys.executable, '../title/title.py', 'at', 'walk', '1', '0x6800', str(TITLE), '0x4000', '255', '0x5800'], stdout=subprocess.PIPE, text=True, check=True).stdout)
open('build/data.c', 'w').write(code)
open('build/data.h', 'w').write(header)
flags = ['-Wm-yC', '-Wm-yt0x19', '-Wm-yo4', '-Wm-ynLAKESIDE', '-Wf--max-allocs-per-node20000'] + (['-Wf-DMEASURE'] if os.environ.get('MEASURE') else [])
subprocess.run([os.environ['GBDK'] + '/bin/lcc', *flags, '-o', 'code.gbc', 'main.c', 'title.c', 'title.s', 'data.c', 'fast.s', 'walk.s', 'music.s'], cwd='build', check=True)
program = np.fromfile('build/code.gbc', np.uint8)
assert len(program) <= 4 * BANK and not rom[:2 * BANK].any()
for bank in (0, 1):
    print(f'bank {bank}: {np.isin(program[bank * BANK:(bank + 1) * BANK], (0, 255), invert=True).nonzero()[0].max() + 1} of {BANK} bytes used')
rom[:2 * BANK] = program[:2 * BANK]
assert (program[BANK + 0x2800:2 * BANK] == 255).all()
rom[BANK + 0x2800:BANK + 0x2800 + 6120] = np.fromfile('../title/baked/walk.tiles', np.uint8)

# ---- size and checksums
rom[0x148], rom[0x14D:0x150] = 7, 0
check = 0
for v in rom[0x134:0x14D]:
    check = (check - int(v) - 1) & 255
rom[0x14D] = check
total = int(rom.sum(dtype=np.uint64)) & 0xFFFF
rom[0x14E], rom[0x14F] = total >> 8, total & 255
rom.tofile(sys.argv[1])
print(sys.argv[1], hashlib.sha256(rom.tobytes()).hexdigest())
