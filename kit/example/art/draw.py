#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
"""Draws the example's art: garden.png (one screen) and sprites.png. Needs numpy and Pillow.

You don't need to run this to build the example. It is here so you can change the picture."""
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent

GRASS = (10, 17, 9)
PALETTES = {                      # color 0, 1, 2, 3 as Game Boy Color steps, 0 to 31
    "grass":   [GRASS, (7, 12, 8), (14, 21, 10), (20, 26, 12)],
    "path":    [GRASS, (15, 13, 12), (22, 20, 17), (26, 24, 20)],
    "wall":    [GRASS, (31, 29, 22), (21, 16, 13), (7, 5, 7)],     # the lamp uses this palette too
    "tree":    [GRASS, (3, 8, 6), (5, 14, 8), (11, 21, 9)],
    "red":     [GRASS, (29, 7, 9), (31, 23, 8), (5, 12, 7)],
    "blue":    [GRASS, (13, 12, 29), (28, 22, 31), (5, 12, 7)],
    "pond":    [GRASS, (4, 11, 20), (8, 18, 26), (21, 20, 18)],
    "bar":     [(3, 4, 9), (31, 31, 29), (31, 22, 8), (12, 16, 25)],
}
NAMES = list(PALETTES)
rng = np.random.default_rng(11)
W, H = 160, 144
color = np.zeros((H, W), np.uint8)            # which of the four colors
pal = np.zeros((H // 8, W // 8), np.uint8)    # which palette, one per tile

def tiles(x, y, w, h, name): pal[y:y + h, x:x + w] = NAMES.index(name)
def stamp(rows, px, py, name):
    """Paint a pattern of digits; '.' leaves the grass alone."""
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch != ".": color[py + j, px + i] = int(ch)
    tiles(px // 8, py // 8, (len(rows[0]) + px % 8 + 7) // 8, (len(rows) + py % 8 + 7) // 8, name)

# grass: a few tufts, repeated so that it stays under 256 tiles
tuft = [np.zeros((8, 8), np.uint8) for _ in range(6)]
for t in tuft[1:]:
    for _ in range(3):
        y, x = rng.integers(1, 7, 2); t[y, x] = 1; t[y - 1, x] = 2
        if x < 7: t[y, x + 1] = 1
tuft[5][3, 3] = 3; tuft[5][2, 4] = 2
for y in range(16):
    for x in range(20):
        color[y * 8:y * 8 + 8, x * 8:x * 8 + 8] = tuft[rng.choice(6, p=[.3, .2, .16, .14, .14, .06])]

# path: round stones on grass
stone = ["..333333", ".3333322", "33333222", "33332222", "33322221", "33222211", ".2222111", "..11111."]
stone2 = ["33333...", "333322.1", "33222211", "3222211.", ".22111..", "...1..33", ".1..3332", "1..33222"]
def path(x, y, k=0): stamp(stone if (x * 7 + y * 3 + k) % 3 else stone2, x * 8, y * 8, "path")
for y in range(8, 15):
    path(9, y); path(10, y, 1)
for x in range(3, 17): path(x, 8)

# whitewashed walls: a lit top, a shaded face
top = ["11111111", "11111111", "11111112", "11111111"]
face = ["22222222", "22232222", "22222223", "33333333"]
def wall_h(x0, x1, y):
    for x in range(x0, x1): stamp(top + face, x * 8, y * 8, "wall")
def wall_v(x, y0, y1):
    for y in range(y0, y1): stamp(["21111113"] * 3 + ["21111123"] + ["21111113"] * 4, x * 8, y * 8, "wall")
wall_v(0, 1, 16); wall_v(19, 1, 16)
wall_h(0, 20, 0); wall_h(0, 9, 15); wall_h(11, 20, 15)
wall_h(3, 7, 5); wall_h(13, 17, 5)
wall_v(13, 11, 14); wall_v(6, 11, 14)

# trees, 16 by 16
tree = ["................", ".....2332.......", "...22333322.....", "..2233322232....", ".223322223322...", ".2322212233322..",
        "22222112223332..", "2212221122232221", "2211222112222221", ".211122222212211", ".21112211221121.", "..1111222111111.",
        "...11111111111..", ".....111111.....", ".......11.......", "................"]
for x, y in ((2, 2), (8, 2), (16, 2), (2, 12), (16, 12), (3, 9)): stamp(tree, x * 8, y * 8, "tree")

# flower beds
bed = [["...1....", "..121.1.", "...1.121", ".3.3..1.", ".33.1.3.", "...121.3", "....1.3.", "..3..33."],
       [".1......", "121..1..", ".1..121.", ".33..1..", "..3.3..1", "1..33.12", "21..3..1", "1..33..."]]
for i, (x, y, n) in enumerate([(4, 6, "red"), (5, 6, "red"), (3, 6, "red"), (14, 6, "blue"), (15, 6, "blue"), (16, 6, "blue"),
                              (7, 13, "blue"), (12, 13, "red"), (7, 12, "blue"), (12, 12, "red")]):
    stamp(bed[i % 2], x * 8, y * 8, n)

# pond, with stones around it
py, px = np.mgrid[0:24, 0:24]; r = np.hypot((px - 11.5) / 11.5, (py - 11.5) / 11.0)
p = np.where(r < .74, 1, np.where(r < .98, 3, 0)).astype(np.uint8)
p[(r < .70) & ((py + (px // 3)) % 7 == 0) & (px % 8 < 5)] = 2
p[(r >= .74) & (r < .98) & ((np.degrees(np.arctan2(py - 11.5, px - 11.5)) % 36) < 5)] = 0
color[72:96, 128:152] = 0; color[72:96, 128:152] = p; tiles(16, 9, 3, 3, "pond")

# the lamp: 16 by 16, same cream color as the walls
lamp = ["......3333......", ".....322223.....", "....31111113....", "...3111111113...", "...3111111113...", "...3111111113...",
        "...3111111113...", "....31111113....", ".....322223.....", "......3333......", ".......33.......", ".......33.......",
        "......3333......", ".....322223.....", ".....333333.....", "................"]
color[56:72, 72:88] = 0; stamp(lamp, 72, 56, "wall")

# status bar, two rows
FONT = {"A": "0110100111111001", "B": "1110111010011110", "D": "1110100110011110", "E": "1111111010001111", "G": "0111100010110111", "H": "1001111110011001",
        "I": "111010010111", "L": "1000100010001111", "M": "10001110111010110001", "N": "1001110110111001", "O": "0110100110010110", "P": "1110100111101000",
        "R": "1110100111101001", "S": "0111110000111110", "T": "111010010010", "V": "1010101010100100", "Y": "101101010010", "W": "10001101011010101010", " ": "00000000"}
color[128:144] = 0; color[128] = 3; tiles(0, 16, 20, 2, "bar")
def text(s, x, y, c):
    for ch in s:
        g = FONT[ch]; w = len(g) // 4
        for j in range(4):
            for i in range(w):
                if g[j * w + i] == "1": color[y + 2 * j:y + 2 * j + 2, x + i] = c
        x += w + 1
text("A", 30, 133, 2); text("LAMP", 38, 133, 1); text("B", 78, 133, 2); text("DAY OR NIGHT", 86, 133, 1)

def rgb(c): return tuple((v << 3) | (v >> 2) for v in c)
flat = np.array([[rgb(c) for c in PALETTES[n]] for n in NAMES], np.uint8)
img = flat[np.repeat(np.repeat(pal, 8, 0), 8, 1), color]
Image.fromarray(img).save(HERE / "garden.png")

# sprites: gardener (front, back, side; 8x16 each), lantern flame, moth
S = {"gardener": [(0, 0, 0), (7, 4, 5), (30, 21, 15), (24, 9, 8)], "flame": [(0, 0, 0), (31, 26, 12), (31, 15, 5), (7, 5, 7)],
     "moth": [(0, 0, 0), (20, 31, 24), (9, 24, 22), (7, 5, 7)]}
hat = ["..3333..", ".333333.", "33333333"]
front = hat + [".122221.", ".121121.", ".122221.", "..1221..", ".133331.", "13333331", "12333321", ".133331.", ".133331.", ".11..11.", ".1....1."]
back = hat + [".111111.", ".111111.", ".111111.", "..1111..", ".133331.", "13333331", "12333321", ".133331.", ".133331.", ".11..11.", ".1....1."]
side = hat + [".111222.", ".111212.", ".112222.", "..1222..", "..1331..", ".133331.", ".133321.", ".133331.", ".133331.", "..1.11..", "..1..1.."]
flame = ["...3....", "..333...", ".31113..", ".31213..", ".31113..", ".33333.."]
moth = [".1...1..", "121.121.", ".12221..", "..121...", "...1...."]
sheet = np.zeros((16, 40), np.uint8); which = [0, 0, 0, 1, 2]
for k, rows in enumerate((front, back, side, flame, moth)):
    y0 = 16 - len(rows) if k < 3 else 5
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch != ".": sheet[y0 + j, k * 8 + i] = int(ch)
names = list(S); key = (255, 0, 255)
out = np.array([[key if not sheet[y, x] else rgb(S[names[which[x // 8]]][sheet[y, x]]) for x in range(40)] for y in range(16)], np.uint8)
Image.fromarray(out).save(HERE / "sprites.png")

# what the game loads, in the Game Boy's own layout
def encode(t): return b"".join(bytes([int("".join(str(v & 1) for v in r), 2), int("".join(str(v >> 1) for v in r), 2)]) for r in t)
def words(cs): return b"".join((r | g << 5 | b << 10).to_bytes(2, "little") for r, g, b in cs)
def write_bin(name, data):
    with open(HERE / name, "wb") as f: f.write(data)
seen, order, tmap = {}, [], bytearray()
for y in range(18):
    for x in range(20):
        t = encode(color[y * 8:y * 8 + 8, x * 8:x * 8 + 8])
        if t not in seen: seen[t] = len(order); order.append(t)
        tmap.append(seen[t])
assert len(order) <= 256, len(order)
write_bin("tiles.bin", b"".join(order)); write_bin("map.bin", tmap); write_bin("attributes.bin", pal.tobytes())
write_bin("palettes.bin", b"".join(words(PALETTES[n]) for n in NAMES))
write_bin("sprites.bin", b"".join(encode(sheet[y:y + 8, k * 8:k * 8 + 8]) for k in range(5) for y in (0, 8)))
write_bin("sprite_palettes.bin", b"".join(words(S[n]) for n in names))
solid = np.isin(pal, [NAMES.index(n) for n in ("wall", "tree", "pond", "bar")])
write_bin("solid.bin", solid.astype(np.uint8).tobytes())
print(len(order), "tiles")
# the same palettes at night, for consoles without the light part
def night(c): return tuple(int(v * k + .5) for v, k in zip(c, (.34, .40, .62)))
def night_set(ps, keep): return b"".join(words([c if (n, i) in keep else night(c) for i, c in enumerate(ps[n])]) for n in ps)
write_bin("night_palettes.bin", night_set(PALETTES, {("bar", i) for i in range(4)}))
write_bin("night_sprite_palettes.bin", night_set(S, {("flame", 1), ("flame", 2), ("moth", 1), ("moth", 2)}))
