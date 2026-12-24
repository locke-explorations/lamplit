# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""The title pictures: LAMPLIT over the lake, lit by its own letters.

    python3 title.py draw [NAMES]    works out all the pictures again and puts them into baked/ (needs node, numpy and Pillow, 10 seconds a title)
    python3 title.py at walk BANK TILES BANK_A AT_A BANK_B AT_B > title_at.h      says where a cartridge keeps them. Numbers as in C

The lake is one picture of the lakeside with the live light, night/ (its colors, the label of every dot and the light table, taken at dusk with night.js).
The letters are put into it as things that glow, and the light part's own program lights leaves, trees and lake with them, once for every number of burning letters."""
import os
import subprocess
import sys

here = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, here)
from letters import LETTERS, draw, width

# name: title, buttons, the notes the letters ring (E minor 7 for Skyfire, D for the island's piece, A minor 7 for the firefly's harp)
E_MINOR, D_MAJOR, A_MINOR = 'E5 G5 B5 D6 E6 G6 B6', 'D5 F#5 A5 B5 D6 F#6 A6', 'A4 C5 E5 G5 A5 C6 E6'
TITLES = {
    'walk': ('THE LAKESIDE WALK', [('< >', 'WALK'), ('^ _', 'CHANGE THE HOUR'), ('A', 'STOP, WALK ON'), ('B', 'RUN TIME FAST'), ('SELECT', 'MUSIC'), ('START', 'PAUSE')], E_MINOR),
    'sunset': ('SUNSET BY THE LAKE', [('A', 'SKIP A STONE'), ('^ _', 'CHANGE THE HOUR'), ('B', 'RUN TIME FAST'), ('SELECT', 'MUSIC'), ('START', 'PAUSE')], E_MINOR),
    'wind': ('SUNSET IN THE WIND', [('A', 'SKIP A STONE'), ('^ _', 'CHANGE THE HOUR'), ('B', 'RUN TIME FAST'), ('SELECT', 'MUSIC'), ('START', 'PAUSE')], E_MINOR),
    'island': ('THE TURNING ISLAND', [('< >', 'TURN'), ('^ _', 'WHIRL THE YEAR'), ('A', 'STOP, TURN ON'), ('B', 'FASTER'), ('SELECT', 'MUSIC'), ('START', 'PAUSE')], D_MAJOR),
    'firefly': ('BE THE FIREFLY', [('< > ^ _', 'FLY'), ('B', 'FASTER'), ('A', 'FLIES BY ITSELF'), ('SELECT', 'FLICKER OFF, ON'), ('START', 'PAUSE')], A_MINOR),
}
ONLY = ['THIS GAME CAN ONLY', 'BE PLAYED ON', 'GAME BOY COLOR']


def big_letters():
    """The letters of LAMPLIT, 20 dots high with strokes of 4: one mask of the whole screen for each."""
    import numpy as np
    H, S, shape = 20, 4, {}
    blank = lambda w: np.zeros((H, w), bool)
    a = blank(13); a[:, :S] = a[-S:] = True; shape['L'] = a
    a = blank(14); a[:, :S] = a[:, -S:] = a[:S] = a[11:14] = True; a[0, [0, 1, -1, -2]] = a[1, [0, -1]] = False; shape['A'] = a
    a = blank(18); a[:, :S] = a[:, -S:] = True
    for y in range(12):
        c = S - 1 + int(y * .62)
        a[y:y + 5, c:c + 2] = a[y:y + 5, 16 - c:18 - c] = True
    shape['M'] = a
    a = blank(14); a[:, :S] = a[:S] = a[9:9 + S] = a[:13, -S:] = True; a[[0, 0, 1, 12, 12, 11], [-1, -2, -1, -1, -2, -1]] = False; shape['P'] = a
    a = blank(4); a[:] = True; shape['I'] = a
    a = blank(14); a[:S] = a[:, 5:9] = True; shape['T'] = a
    word, gap, out = 'LAMPLIT', 5, []
    x = (160 - sum(shape[c].shape[1] for c in word) - gap * 6) // 2
    for c in word:
        m = np.zeros((144, 160), bool)
        m[26:26 + H, x:x + shape[c].shape[1]] = shape[c]
        x += shape[c].shape[1] + gap
        out.append(m)
    return out


def pictures(title, lines):
    """0 to 7 burning letters, then three darker ones for the way out."""
    import numpy as np
    night = lambda f, t: np.fromfile(f'{here}/night/dusk.{f}', t)
    colors, label, table = night('colors', '<u2').reshape(144, 160), night('labels', np.uint8).reshape(144, 160), night('table', np.uint8)
    flies = (label & 63) > 31                   # the fireflies of that moment go, the dots beside them take their place
    for y, x in zip(*np.nonzero(flies)):
        s = (x + 3) % 160 if not flies[y, (x + 3) % 160] else (x - 3) % 160
        colors[y, x], label[y, x] = colors[y, s], label[y, s]
    rgb = np.stack([colors & 31, colors >> 5 & 31, colors >> 10 & 31], -1) * np.where((label < 32) & ((label & 3) == 0), .62, .9)[..., None]     # a darker sky
    rgb = rgb.round().astype(int)
    colors = (rgb[..., 0] | rgb[..., 1] << 5 | rgb[..., 2] << 10).astype('<u2')
    letters = big_letters()
    GLOW, PLAIN = 32 + 6 * 4 + 1, 32 + 6 * 4 + 2                # two sprite colors the scene doesn't use

    def lit(n):
        c, l, t = colors.copy(), label.copy(), table.copy()
        for i, m in enumerate(letters):
            c[m] = 31 | 19 << 5 | 5 << 10
            q = np.pad(m, 1)
            l[m] = PLAIN
            if i < n:
                l[m & q[:-2, 1:-1] & q[2:, 1:-1] & q[1:-1, :-2] & q[1:-1, 2:]] = GLOW
        t[64 + GLOW], t[64 + PLAIN], t[128:131] = 1 << 4, 0x0F, np.array([20, 18, 38]) * (.35 + .65 * n / 7)
        run = subprocess.run(['node', f'{here}/night.js', 'light'], input=c.tobytes() + l.tobytes() + t.tobytes(), stdout=subprocess.PIPE, check=True)
        p = np.frombuffer(run.stdout, np.uint8).reshape(144, 160, 4)[..., :3].astype(float)
        for i, m in enumerate(letters):
            p[m] = (255, 232, 150) if i < n else (50, 34, 40)
        return p

    def page(n):
        p, words = lit(n), [0, .15, .3, .45, .6, .75, .9, 1][n]
        p *= np.interp(np.arange(144), [78, 92], [1, .36])[:, None, None]       # calm and dark behind the words
        def put(x, y, text, ink):
            m = np.zeros((160, 200), bool)
            draw(m, x, y, text)
            m = m[:144, :160]
            p[m] = p[m] * (1 - words) + np.array(ink) * words
        put((160 - width(title)) // 2, 84, title, (255, 190, 82))
        for i, (key, what) in enumerate(lines):
            y = 96 + 8 * i + (8 if len(lines) < 5 else 0)
            put(22, y, key, (255, 190, 82))
            put(66, y, what, (222, 214, 206))
        return p
    all_lit = [page(n) for n in range(8)]
    return all_lit + [all_lit[7] * k for k in (.62, .32, .12)]


def draw_all(only=()):
    import numpy as np
    from PIL import Image
    os.makedirs(f'{here}/baked', exist_ok=True)
    for name, (title, lines, _) in TITLES.items():
        if only and name not in only:
            continue
        work = f'{here}/work/{name}'
        os.makedirs(work, exist_ok=True)
        for i, p in enumerate(pictures(title, lines)):
            Image.fromarray(p.round().clip(0, 255).astype(np.uint8)).save(f'{work}/{i:02d}.png')
        subprocess.run(['node', f'{here}/night.js', 'bake', work, f'{here}/baked/{name}'], check=True)


def at(name, bank, tiles, bank_a, at_a, bank_b, at_b):
    """title_at.h: addresses, the notes, and the message for consoles without color with only the letters it needs."""
    title, _, notes = TITLES[name]
    step = dict(zip(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], range(12)))
    pitch = [round(2048 - 131072 / (440 * 2 ** ((step[n[:-1]] - 9) / 12 + int(n[-1]) - 4))) for n in notes.split()]
    text = [(3, 'LAMPLIT'), (5, title)] + [(9 + 2 * i, s) for i, s in enumerate(ONLY)]
    used = sorted(set(''.join(s for _, s in text)) - {' '})
    font, message = [], []
    for c in used:
        rows = LETTERS[c].split()
        font += [int(r.ljust(7, '0').rjust(8, '0'), 2) for r in rows] + [0]
    for row, s in text:
        message += [row, (20 - len(s)) // 2, *(0 if c == ' ' else used.index(c) + 1 for c in s), 255]
    print('// made by title.py')
    for k, v in dict(BANK=bank, TILES=tiles, BANK_A=bank_a, AT_A=at_a, BANK_B=bank_b, AT_B=at_b, NOTES=','.join(map(str, pitch)), FONT=','.join(map(str, font)), MESSAGE=','.join(map(str, message + [255]))).items():
        print(f'#define TITLE_{k} {v}')


if __name__ == '__main__':
    if sys.argv[1:2] == ['draw']:
        draw_all(sys.argv[2:])
    elif len(sys.argv) == 9 and sys.argv[1] == 'at':
        at(*sys.argv[2:])
    else:
        sys.exit(__doc__)
