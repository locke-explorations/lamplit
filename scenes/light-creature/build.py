# SPDX-License-Identifier: GPL-3.0-only
# python3 build.py code: program/life.h and program/life.bin from species.json.  python3 build.py cartridge: light-creature.gbc
import sys
sys.path.insert(0, 'rule')
from machine_code import code, enc
from rule import load
sp = load('species.json'); LIFE, LOOKS = 28, 29   # banks. 1 to 27: 54 sets of tiles, 28: the rule, 29 to 146: 825 looks
if sys.argv[1] == 'code':
    life, at = code(sp); open('program/life.bin', 'wb').write(life); rgb = lambda r, g, b: r >> 1 | (g >> 1) << 5 | (b >> 1) << 10
    leaves = [0, 0x0869, 0x08ED, 0x0C43, 0, 0x0822, 0x0C65, 0]; flies = [0, 0x27FB, 0, 0, 0, 0x7FFF, 0, 0]
    creature = [0, rgb(63, 63, 62), rgb(63, 58, 42), rgb(63, 46, 30)]   # white heart, then gold: the lamp color of its light
    pal = [v >> 8 * k & 255 for v in leaves + flies + creature for k in (0, 1)]; row = lambda v: ', '.join(map(str, v))
    open('program/life.h', 'w').write(f'''// made by build.py from species.json
#define LIFE_BANK {LIFE}
#define LOOK_BANK {LOOKS}
#define PACE 4               // refreshes for a step: 15 steps a second
#define WALLS_AT {at['walls']:#x}
#define PLACE_AT {at['place']:#x}
#define START_X {sp['start'][0]}
#define START_Y {sp['start'][1]}
#define ROOM_L {sp['left']}
#define ROOM_R {sp['right']}
#define ROOM_T ({sp['top']})
#define ROOM_B {sp['deep']}
#define WATER 104            // the lake closes over it here
static const uint16_t EGGS[] = {{{row(sp['eggs'])}}};
static const uint8_t ENC[64] = {{{row(enc(v) for v in range(64))}}};
static const uint8_t PALETTE[40] = {{{row(pal)}}};
''')
else:
    prog = open('program/code.gbc', 'rb').read()
    if any(v not in (0, 255) for v in prog[0x4000:]): raise SystemExit('the program is larger than 16 KB')
    rom = bytearray(0x400000); rom[:0x4000] = prog[:0x4000]; life = open('program/life.bin', 'rb').read(); rom[LIFE * 0x4000:LIFE * 0x4000 + len(life)] = life
    for k in range(54):   # 5,760 bytes of tiles, then the attributes twice, for either half of video memory
        t = open(f'light/{k}.tiles', 'rb').read(); at = (1 + (k >> 1)) * 0x4000 + (k & 1) * 0x2000; rom[at:at + 5760] = t[:5760]
        for half in (0, 1):
            for y in range(18):
                for c in range(32):   # the lake moves sideways by a dot, so its edges go on a little
                    x = c if c < 20 else 19 if c == 20 else 0 if c == 31 else -1
                    rom[at + 5760 + 576 * half + y * 32 + c] = half << 3 if x < 0 else t[5760 + y * 20 + x] | half << 3 | (0x20 if c >= 20 else 0)
    looks = open('light/looks.bin', 'rb').read()
    for g in range(825): at = (LOOKS + g // 7) * 0x4000 + g % 7 * 2336; rom[at:at + 2336] = looks[g * 2336:g * 2336 + 2336]
    for i, c in enumerate(b'LIGHTLIFE\0\0\0\0\0\0'): rom[0x134 + i] = c
    rom[0x143] = 0xC0; rom[0x144] = rom[0x145] = 0x30; rom[0x146] = 0; rom[0x147] = 0x19; rom[0x148] = 7; rom[0x149] = 0; rom[0x14A] = 1; rom[0x14B] = 0x33; rom[0x14C] = 0
    c = 0
    for i in range(0x134, 0x14D): c = (c - rom[i] - 1) & 255
    rom[0x14D] = c; rom[0x14E] = rom[0x14F] = 0; s = sum(rom) & 65535; rom[0x14E], rom[0x14F] = s >> 8, s & 255
    open('light-creature.gbc', 'wb').write(rom); print('light-creature.gbc, the program ends at', hex(max(i for i in range(0x4000) if prog[i] not in (0, 255))))
