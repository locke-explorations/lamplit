# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
"""What the five drawings share: a canvas of named colors, a small font, and the way into the Game Boy's own layout.

A scene paints with color names. Each name has a color (red, green, blue, 0 to 31) and a mark for the light, so the
light table comes from the same list as the palettes. Every 8 by 8 tile gets the palette that fits it best."""
import math, random
from pathlib import Path
import numpy as np
from PIL import Image

W, H = 160, 144
FONT = {k: v.split() for k, v in {
    "A": ".#. #.# ### #.# #.#", "B": "##. #.# ##. #.# ##.", "C": ".## #.. #.. #.. .##", "D": "##. #.# #.# #.# ##.", "E": "### #.. ##. #.. ###",
    "F": "### #.. ##. #.. #..", "G": ".## #.. #.# #.# .##", "H": "#.# #.# ### #.# #.#", "I": "### .#. .#. .#. ###", "K": "#.# #.# ##. #.# #.#",
    "L": "#.. #.. #.. #.. ###", "M": "#...# ##.## #.#.# #...# #...#", "N": "#..# ##.# #.## #..# #..#", "O": ".#. #.# #.# #.# .#.", "P": "##. #.# ##. #.. #..",
    "R": "##. #.# ##. #.# #.#", "S": ".## #.. .#. ..# ##.", "T": "### .#. .#. .#. .#.", "U": "#.# #.# #.# #.# ###", "V": "#.# #.# #.# #.# .#.",
    "W": "#...# #...# #.#.# ##.## #...#", "Y": "#.# #.# .#. .#. .#.", "J": "..# ..# ..# #.# .#.", " ": ".. .. .. .. ..",
    "<": "..# .## ### .## ..#", ">": "#.. ##. ### ##. #.."}.items()}

def rgb(c): return tuple(v << 3 | v >> 2 for v in c)
def words(cs): return b"".join((r | g << 5 | b << 10).to_bytes(2, "little") for r, g, b in cs)
def encode(t): return b"".join(bytes([int("".join(str(v & 1) for v in r), 2), int("".join(str(v >> 1) for v in r), 2)]) for r in t)

class Canvas:
    def __init__(self, colors, palettes, seed=1):
        """colors: name -> (r, g, b, mark). palettes: up to 8 rows of 4 names"""
        self.colors, self.palettes = colors, palettes
        self.names = list(colors)
        self.px = np.zeros((H, W), np.int16)
        self.r, self.over = random.Random(seed), set() # over: palettes whose colors 1 to 3 cover sprites
        self.where = {len(palettes) - 1: (17, 17)} # palette -> first and last tile row it may be used in
    def n(self, name): return self.names.index(name)
    def dot(self, x, y, name):
        x, y = int(x), int(y)
        if 0 <= x < W and 0 <= y < H: self.px[y, x] = self.n(name)
    def at(self, x, y): return self.names[self.px[int(y), int(x)]] if 0 <= x < W and 0 <= y < H else None
    def rect(self, x, y, w, h, name): self.px[max(0, y):y + h, max(0, x):x + w] = self.n(name)
    def poly(self, points, name):
        from PIL import ImageDraw
        m = Image.new("1", (W, H)); ImageDraw.Draw(m).polygon(points, fill=1); self.px[np.array(m)] = self.n(name)
    def disc(self, cx, cy, rx, ry, name):
        y, x = np.mgrid[0:H, 0:W]; self.px[((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1] = self.n(name)
    def crescent(self, before, cx, cy, r):
        """cut a round bite: what was there before comes back"""
        y, x = np.mgrid[0:H, 0:W]; m = (x - cx) ** 2 + (y - cy) ** 2 <= r * r; self.px[m] = before[m]
    def line(self, x0, y0, x1, y1, name, width=1):
        from PIL import ImageDraw
        m = Image.new("1", (W, H)); ImageDraw.Draw(m).line((x0, y0, x1, y1), fill=1, width=width); self.px[np.array(m)] = self.n(name)
    def stamp(self, rows, x, y, key):
        """rows of characters. key: character -> color name. '.' leaves what is there"""
        for j, row in enumerate(rows):
            for i, ch in enumerate(row):
                if ch in key: self.dot(x + i, y + j, key[ch])
    def bands(self, y0, y1, names, x0=0, x1=W):
        """from the first color down to the last, with an ordered dither in between"""
        bayer = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16
        for y in range(y0, y1):
            f = (y - y0) / max(1, y1 - y0 - 1) * (len(names) - 1)
            for x in range(x0, x1):
                k = int(f); part = f - k
                part = min(1, max(0, (part - .3) / .4)) # flat bands, with a short dither where they meet
                self.px[y, x] = self.n(names[min(len(names) - 1, k + (part > bayer[y % 4, x % 4]))])
    def text(self, s, x, y, name):
        for ch in s:
            for j, row in enumerate(FONT[ch]):
                for i, v in enumerate(row):
                    if v == "#": self.dot(x + i, y + j, name)
            x += len(FONT[ch][0]) + 1
        return x
    def pine(self, cx, base, h, w, dark, mid, light, trunk=None):
        top, r = base - h, self.r
        tiers = max(3, h // 9)
        for y in range(top, base):
            t = (y - top) / h
            saw = (t * tiers) % 1
            half = w / 2 * (t ** .85) * (.62 + .38 * saw) + r.random() * 1.2
            for x in range(int(cx - half), int(cx + half) + 1):
                side = (x - cx) / (half + .5)
                c = dark
                if saw < .55 and side < .25 and (x + y) % 2 == 0: c = mid
                if saw < .4 and side < -.1: c = mid
                if saw < .28 and side < -.35 and (x * 3 + y) % 4: c = light
                self.dot(x, y, c)
        if trunk: self.rect(int(cx) - 1, base, 3, 3, trunk)

    def leaves(self, blobs, dark, mid, light):
        """a crown of leaves from round clumps (x, y, radius), lit from the upper left"""
        r = self.r
        for cx, cy, R in sorted(blobs, key=lambda b: b[1]):
            grain = [[r.random() for _ in range(40)] for _ in range(40)]
            for y in range(int(cy - R), int(cy + R) + 1):
                for x in range(int(cx - R * 1.25), int(cx + R * 1.25) + 1):
                    d = math.hypot((x - cx) / 1.25, y - cy) / R
                    n = grain[(y // 2) % 40][((x + y // 2 % 2) // 3) % 40]
                    if d > .84 + .2 * n: continue
                    v = -.45 * (x - cx) / R - .85 * (y - cy) / R + (n - .5) * .9
                    self.dot(x, y, light if v > .62 else mid if v > .05 else dark)

    def tiles(self):
        """tile data, map, attributes and the picture as the console shows it"""
        idx = [[self.n(c) for c in p] for p in self.palettes]
        value = np.array([c[:3] for c in self.colors.values()], float) * (1, 1.25, .9)
        apart = ((value[:, None] - value[None]) ** 2).sum(-1)
        seen, order, tmap, attr, wrong = {}, [], bytearray(), bytearray(), 0
        self.shown, self.label = self.px.copy(), np.zeros((H, W), np.uint8)
        for ty in range(18):
            for tx in range(20):
                t = self.px[ty * 8:ty * 8 + 8, tx * 8:tx * 8 + 8]
                cost = [sum(min(apart[v, i] for i in p) * n for v, n in zip(*np.unique(t, return_counts=True))) for p in idx]
                for k, (first, last) in self.where.items():
                    if not first <= ty <= last: cost[k] = 1e12
                p = int(np.argmin(cost))
                pick = {v: int(np.argmin([apart[v, i] for i in idx[p]])) for v in np.unique(t)}
                out = np.vectorize(pick.get)(t); wrong += int((np.array(idx[p])[out] != t).sum())
                self.shown[ty * 8:ty * 8 + 8, tx * 8:tx * 8 + 8] = np.array(idx[p])[out]
                self.label[ty * 8:ty * 8 + 8, tx * 8:tx * 8 + 8] = p * 4 + out
                e = encode(out)
                if e not in seen: seen[e] = len(order); order.append(e)
                n = seen[e]; tmap.append(n & 255); attr.append(p | (8 if n > 255 else 0) | (128 if p in self.over else 0))
        assert len(order) <= 448, f"{len(order)} tiles"
        print(f"  {len(order)} tiles, {wrong} dots took a neighboring color")
        return b"".join(order), bytes(tmap), bytes(attr)
    def bg_words(self): return b"".join(words([self.colors[c][:3] for c in p]) for p in self.palettes)
    def bg_marks(self): return [[self.colors[c][3] for c in p] for p in self.palettes]
    def image(self): return Image.fromarray(np.array([rgb(c[:3]) for c in self.colors.values()], np.uint8)[self.shown])

def sprite(rows, tall=16):
    """rows of 0-3 and '.', as columns of 8 by 16 sprites from left to right. Shorter ones stand at the bottom"""
    w = max(map(len, rows)); w += -w % 8
    a = np.zeros((tall, w), np.uint8)
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch != ".": a[tall - len(rows) + j, i] = int(ch)
    return b"".join(encode(a[y:y + 8, x:x + 8]) for x in range(0, w, 8) for y in range(0, tall, 8))

def flame(w, h, seed, tall=32, cell=16):
    """one picture of a fire, as sprite rows: 1 the bright heart, 2 orange, 3 red tips"""
    r = random.Random(seed); a, b, k = r.random() * 6, r.random() * 6, r.random() * 6
    rows = []
    for y in range(tall):
        up = (tall - 1 - y) / h # 0 at the foot, 1 at the tip
        row = ""
        for x in range(cell):
            mid = cell / 2 - .5 + up * 2.6 * math.sin(a + up * 4)
            half = w / 2 * (min(1, .62 + up * 2.4) * max(0, 1 - up) ** .72) * (1 + .22 * math.sin(b + up * 9))
            tongue = .55 * abs(math.sin(k + x * .75)) * up
            d = abs(x - mid) / half if half > .3 and up <= 1 else 9
            d += tongue
            row += "1" if d < .52 - up * .42 else "2" if d < .86 - up * .12 else "3" if d < 1.12 else "."
        rows.append(row)
    return rows

def table_text(name, bg, obj, ambient, c, bg2=None, obj2=None):
    """the light table as editor.html writes it"""
    P = [0x0F] * 4
    first = bg + [P] * (8 - len(bg)) + obj + [P] * (8 - len(obj)); second = (bg2 or [P] * 8) + (obj2 or []) + [P] * (8 - len(obj2 or []))
    who = lambda p: f"background {p}" if p < 8 else f"sprite {p - 8}"
    k, x = ("//", "0x") if c else (";", "$")
    row = lambda m: ", ".join(f"{x}{v:02X}" for v in m)
    rows = lambda t: "\n".join(f"        {{{row(m)}}}, // {who(p)}" if c else f"    db {row(m)} ; {who(p)}" for p, m in enumerate(t))
    top = f"""{k} The light table "{name}", written by draw.py in the way of editor.html. To change it, open the built game in the editor.
{k} One row per palette, one mark for each of its colors 0, 1, 2, 3. A mark is two digits: the first says how much
{k} light it gives, the second how much it blocks. {x}80 is a lantern, {x}0A a wall, {x}00 nothing, {x}0F always plain.
"""
    amb = ", ".join(map(str, ambient))
    if c: return top + f"""// Include it in one .c file, after light.h.
const light_table_t {name} = {{
    {{ // Second set: tiles and sprites with LIGHT_SECOND in their attribute byte.
{rows(second)}
    }}, {{ // First set: everything else.
{rows(first)}
    }},
    {{{amb}}}, // light that is everywhere: red, green, blue
    LIGHT_ON
}};
"""
    return top + f"""; Include it once, after light.inc. It brings its own section, so it can stand at the top of your file.
PUSHS
SECTION "Light table {name}", ROM0
{name}::
    ; Second set: tiles and sprites with LIGHT_SECOND in their attribute byte.
{rows(second)}
    ; First set: everything else.
{rows(first)}
    db {amb} ; light that is everywhere: red, green, blue
    db LIGHT_ON
POPS
"""

def write(scene, canvas, sprites, obj, ambient, bg2=None, obj2=None, more={}):
    """sprites: bytes. obj: rows of four (r, g, b, mark)"""
    here = Path(__file__).resolve().parent / scene
    for d in ("art", "gbdk", "rgbds"): (here / d).mkdir(parents=True, exist_ok=True)
    tiles, tmap, attr = canvas.tiles()
    pad = lambda ps, n: ps + [[(0, 0, 0, 15)] * 4] * (n - len(ps))
    files = {"tiles.bin": tiles[:4096], "tiles2.bin": tiles[4096:] or bytes(16), "map.bin": tmap, "attributes.bin": attr, "sprites.bin": sprites,
             "palettes.bin": canvas.bg_words() + bytes(8 * (8 - len(canvas.palettes))),
             "sprite_palettes.bin": b"".join(words([c[:3] for c in p]) for p in pad(obj, 8)), **more}
    assert len(sprites) <= 1024, "64 sprite tiles at most"
    for f, data in files.items(): (here / "art" / f).write_bytes(data)
    canvas.image().save(here / "art" / "picture.png")
    marks = [[c[3] for c in p] for p in obj]
    for c, f in ((True, f"gbdk/{scene}_light.h"), (False, f"rgbds/{scene}_light.inc")):
        (here / f).write_text(table_text(f"{scene}_light", canvas.bg_marks(), marks, ambient, c, bg2, obj2))
