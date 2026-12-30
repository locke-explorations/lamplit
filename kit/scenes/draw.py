#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
"""Draws the art of the five scenes and writes what they load. Needs numpy and Pillow.

    python3 kit/scenes/draw.py [campfire ...]

You don't need to run this to build a scene. It is here so you can change the pictures."""
import math, sys
from art import *

def bar(c, words, y=17):
    """the last row of the screen: button in one color, what it does in another"""
    c.rect(0, y * 8, W, 8, "bar")
    x = 6
    for button, does in words: x = c.text(does, c.text(button, x, y * 8 + 2, "key") + 1, y * 8 + 2, "say") + 8
BAR = {"bar": (2, 2, 6, 15), "say": (27, 27, 25, 15), "key": (31, 22, 8, 15), "bar3": (10, 11, 18, 15)}

def campfire():
    colors = {
        "sky1": (9, 13, 24, 0), "sky2": (13, 18, 27, 0), "sky3": (19, 22, 28, 0), "star": (31, 31, 28, 0x20), "moon": (31, 30, 25, 0x60), "crater": (27, 26, 23, 0x40),
        "hill": (10, 14, 21, 0), "far": (6, 11, 15, 1), "dark": (3, 8, 9, 3), "leaf": (6, 14, 11, 3), "light": (12, 21, 13, 2),
        "grass1": (9, 15, 9, 0), "grass2": (13, 20, 10, 0), "grass3": (18, 25, 12, 0), "dirt1": (17, 13, 9, 0), "dirt2": (22, 17, 11, 0), "dirt3": (11, 7, 6, 3),
        "stone": (19, 19, 20, 4), "tent1": (29, 13, 8, 3), "tent2": (31, 20, 11, 2), "tent3": (18, 7, 8, 5), **BAR}
    c = Canvas(colors, [
        ["sky1", "sky2", "star", "moon"], ["sky2", "sky3", "hill", "far"], ["dark", "leaf", "light", "sky2"], ["dark", "leaf", "far", "grass1"],
        ["grass1", "grass2", "grass3", "dirt1"], ["dirt1", "dirt2", "dirt3", "stone"], ["tent1", "tent2", "tent3", "dark"], ["bar", "say", "key", "bar3"]], 5)
    c.bands(0, 84, ["sky1", "sky2", "sky2", "sky3"])
    for _ in range(46): c.dot(c.r.randrange(W), int(c.r.random() ** 1.6 * 44), "star")
    sky = c.px.copy(); c.disc(121, 25, 9, 9, "moon"); c.crescent(sky, 125, 22, 8)
    for x in range(W): # hills, then a far line of trees
        y = 66 + 6 * math.sin(x / 19 + 1) + 4 * math.sin(x / 8.5)
        c.rect(x, int(y), 1, 40, "hill")
    for x in range(0, W, 5): c.pine(x + c.r.randrange(3), 94, 20 + c.r.randrange(9), 9, "far", "far", "far")
    c.rect(0, 92, W, 44, "grass1")
    for x, base, h, w in ((19, 97, 65, 34), (143, 98, 71, 38), (45, 95, 47, 24), (119, 95, 44, 23), (0, 102, 78, 40), (161, 106, 74, 36), (66, 94, 31, 17), (100, 94, 28, 16)):
        c.pine(x, base, h, w, "dark", "leaf", "light")
    for _ in range(420): # grass
        x, y = c.r.randrange(W), 97 + int(c.r.random() * 39)
        if c.at(x, y) == "grass1": c.dot(x, y, "grass2"); c.dot(x, y - 1, "grass2" if c.r.random() < .6 else "grass3")
    for y in range(100, 135): # trodden ground around the fire
        for x in range(W):
            d = math.hypot((x - 82) / 45, (y - 118) / 14) + .10 * math.sin(x / 5) * math.sin(y / 3 + 1)
            if d < 1: c.dot(x, y, "dirt2" if d < .55 and (x + y) % 2 or d < .4 else "dirt1")
            elif d < 1.1 and (x + y) % 2: c.dot(x, y, "dirt1")
    # the tent, and the bush behind it
    c.disc(37, 102, 26, 9, "dark")
    for i in range(60): c.dot(14 + c.r.randrange(46), 94 + c.r.randrange(9), "leaf")
    c.poly([(8, 119), (28, 89), (48, 119)], "tent1"); c.poly([(28, 89), (48, 119), (55, 114), (39, 87)], "tent2")
    c.poly([(21, 119), (28, 98), (35, 119)], "tent3"); c.line(28, 89, 8, 119, "tent2"); c.line(28, 89, 48, 119, "tent3"); c.line(34, 88, 52, 116, "tent1")
    # a log to sit on
    c.rect(112, 114, 27, 7, "dirt3"); c.rect(112, 112, 26, 3, "dirt2"); c.line(116, 117, 134, 117, "dirt1"); c.disc(112, 116, 2.6, 4, "dirt2"); c.disc(112, 116, 1, 2, "dirt3")
    # stones around the fire
    for i in range(12):
        a = i / 12 * math.tau; x, y = 84 + 13 * math.cos(a), 119 + 5 * math.sin(a)
        c.disc(x, y, 2.4, 1.9, "stone"); c.rect(int(x) - 1, int(y) + 1, 3, 1, "dirt3")
    bar(c, [("A", "WOOD ON THE FIRE"), ("<>", "WALK")])
    # sprites: three pictures of the fire, two of a big fire, a camper with one foot forward or not, a spark
    camper = ["....2222......", "...222222.....", "..22222222....", "..22111122....", "..2111121.....", "..2111111.....", "...11111......", "....111.......",
              "...33333......", "..3333333.....", ".333333333....", ".333333333....", ".33.333.331...", ".33.333..31...", ".11.333.......", "....3333......",
              "...22222......", "...22222......"]
    stand = camper + ["...22.22......"] * 5 + ["...222222....."]
    step = camper + ["...22.222.....", "..22...22.....", "..22...22.....", ".22.....22....", ".22.....22....", ".222....222..."]
    pictures = [flame(13, 20, 1), flame(13, 22, 5), flame(13, 19, 9), flame(16, 30, 2), flame(16, 31, 6), stand, step]
    data = b"".join(sprite([r.ljust(16, ".") for r in p], 32) for p in pictures) + sprite(["........", "...2....", "..212...", "...2....", "........", "........", "........", "........"])
    obj = [[(0, 0, 0, 0), (31, 27, 12, 0xB0), (31, 17, 4, 0xA0), (28, 8, 3, 0x70)],
           [(0, 0, 0, 0), (30, 22, 16, 3), (7, 9, 17, 6), (28, 8, 9, 6)],
           [(0, 0, 0, 0), (31, 26, 10, 0x60), (31, 14, 4, 0x50), (16, 9, 6, 3)]]
    return c, data, obj, (30, 34, 66)

def fireflies():
    colors = {
        "sky2": (19, 16, 26, 0), "sky3": (28, 20, 24, 0), "sky4": (31, 25, 21, 0), "star": (31, 31, 28, 0x10),
        "far1": (11, 14, 20, 0), "far2": (8, 13, 15, 1), "dark": (4, 9, 8, 3), "leaf": (7, 15, 9, 2), "light": (14, 22, 9, 1),
        "grass1": (8, 16, 9, 0), "grass2": (13, 22, 10, 0), "grass3": (20, 27, 12, 0), "deep": (6, 11, 9, 1),
        "bark1": (10, 7, 8, 7), "bark2": (17, 12, 10, 6), "water1": (9, 13, 22, 0), "water2": (16, 18, 26, 0), "water3": (27, 22, 25, 0),
        "pink": (30, 17, 21, 0), "white": (30, 29, 25, 0), **BAR}
    c = Canvas(colors, [
        ["sky2", "sky3", "sky4", "star"], ["sky3", "sky4", "far1", "far2"], ["dark", "leaf", "light", "sky2"], ["dark", "bark1", "bark2", "grass1"],
        ["grass1", "grass2", "grass3", "deep"], ["water1", "water2", "water3", "deep"], ["grass1", "pink", "white", "deep"], ["bar", "say", "key", "bar3"]], 8)
    c.where.update({5: (11, 15), 6: (8, 16)})
    c.bands(0, 60, ["sky2", "sky2", "sky3", "sky4"])
    for _ in range(16): c.dot(c.r.randrange(90), c.r.randrange(20), "star")
    for x in range(W):
        c.rect(x, int(47 + 5 * math.sin(x / 23 + 2) + 2 * math.sin(x / 7)), 1, 40, "far1")
        c.rect(x, int(54 + 2.5 * math.sin(x / 9) + 2 * abs(math.sin(x / 3.1))), 1, 30, "far2")
    c.rect(0, 64, W, 72, "grass1")
    for y in range(64, 136): # paler far away
        for x in range(W):
            if c.r.random() < .30 * max(0, 1 - (y - 64) / 26): c.dot(x, y, "grass2")
    c.disc(35, 108, 40, 15, "deep"); c.disc(35, 108, 38, 13, "water1") # the pond, with the evening sky in it
    for y in range(96, 121):
        for x in range(0, 76):
            if c.at(x, y) == "water1":
                v = (y - 95) / 26 + .16 * math.sin(x / 6 + y)
                if y % 3 == 0 and v < .75 or v < .3: c.dot(x, y, "water2")
                if y % 4 == 1 and 12 < x < 58 and (x // 5 + y) % 3 and v < .7: c.dot(x, y, "water3")
    for x, y in ((14, 111), (50, 104), (30, 101)): # lily pads
        c.disc(x, y, 5, 1.7, "deep"); c.disc(x, y - .6, 4, 1.1, "deep")
    for _ in range(330):
        x, y = c.r.randrange(W), 72 + int(c.r.random() * 64)
        if c.at(x, y) == "grass1":
            tall = 1 + (y - 60) // 26
            for k in range(tall + 1): c.dot(x + (k > 1), y - k, "grass3" if k == tall and c.r.random() < .5 else "grass2")
    for x, y in ((92, 128), (100, 118), (150, 124), (86, 94), (76, 130), (140, 131), (108, 131), (12, 82), (60, 84), (30, 78)): # flowers
        for dx, dy in ((0, 0), (5, 2), (2, -4)):
            k = "pink" if (x + dx) % 2 else "white"
            for a, b in ((-1, 0), (1, 0), (0, -1), (0, 0)): c.dot(x + dx + a, y + dy + b, k)
            c.dot(x + dx, y + dy + 1, "deep"); c.dot(x + dx, y + dy + 2, "deep")
    # the old tree, and bushes behind it
    c.leaves([(100, 60, 6), (112, 57, 9), (150, 56, 10), (138, 60, 8), (162, 60, 9), (124, 58, 8)], "dark", "leaf", "leaf")
    c.poly([(119, 102), (124, 86), (122, 40), (137, 40), (137, 84), (146, 102), (138, 99), (131, 104), (126, 99)], "bark1")
    c.poly([(121, 100), (127, 84), (126, 44), (130, 44), (131, 84), (130, 98)], "bark2")
    for k in range(26): c.line(124 + c.r.randrange(12), 50 + 2 * k, 125 + c.r.randrange(10), 54 + 2 * k, "bark1")
    c.line(124, 58, 104, 38, "bark1", 4); c.line(135, 54, 152, 36, "bark1", 4)
    c.leaves([(130, 8, 20), (104, 20, 15), (152, 18, 18), (92, 30, 11), (116, 34, 14), (143, 36, 15), (158, 40, 13), (128, 24, 17)], "dark", "leaf", "light")
    for x in (5, 8, 12, 15, 20, 58, 62, 65, 69): # reeds
        y = 121 - abs(x - 36) // 12 + c.r.randrange(4); h = 10 + c.r.randrange(9)
        c.line(x, y, x + 2, y - h, "deep"); c.line(x + 2, y, x + 1, y - h + 5, "grass2") if x % 4 else None
        c.rect(x + 1, y - h - 3, 2, 4, "deep")
    bar(c, [("<>", "WALK"), ("A", "OPEN THE JAR")])
    head = ["....3333....", "...333333...", "..33333333..", "..33322223..", "..33212123..", "..3322222...", "..33.222....", "..3..11....."]
    dress = ["...11111....", "..1111111...", "..11111122..", "..1111..22..", "..1111......", ".111111.....", ".1111111....", "11111111....", "11111111...."]
    stand = head + dress + ["...2..2.....", "...2..2.....", "...3..3.....", "...33.33...."]
    step = head + dress + ["...2...2....", "..2....2....", "..3....33...", "..33........"]
    jar = [".333.", "3...3", ".333.", "33333", "31113", "31113", "31113", ".333."]
    fly = ["...1....", "..121...", "..111...", "...3...."] + ["........"] * 12
    data = b"".join(sprite([r.ljust(16, ".") for r in p], 32) for p in (stand, step)) + sprite([r.ljust(8, ".") for r in jar]) + sprite(fly)
    glow = lambda col, m: [(0, 0, 0, 0), (*col, m), (31, 31, 24, 0), (12, 12, 8, 0)]
    obj = [[(0, 0, 0, 0), (30, 25, 13, 5), (30, 22, 17, 3), (13, 6, 7, 5)], [(0, 0, 0, 0), (29, 31, 12, 0x10), (31, 31, 20, 0), (20, 25, 27, 0)],
           glow((27, 31, 9), 0xB0), glow((31, 28, 9), 0xB0), glow((24, 31, 13), 0xB0), glow((31, 25, 8), 0xB0)]
    second = [[15] * 4] * 2 + [[0, 0xB0, 0, 0]] * 4
    path = bytes(round(16 * math.sin(i / 32 * math.pi)) & 255 for i in range(64)) # a round of a firefly
    return c, data, obj, (54, 56, 90), None, second, {"path.bin": path}

def fireworks():
    colors = {
        "sky1": (6, 7, 18, 0), "sky2": (9, 11, 23, 0), "sky3": (15, 14, 26, 0), "sky4": (24, 17, 25, 0), "star": (30, 30, 31, 0x10),
        "hill": (10, 10, 19, 2), "wall1": (13, 13, 20, 6), "wall2": (18, 16, 22, 6), "roof": (20, 10, 14, 7), "window": (31, 25, 12, 0x40),
        "sea1": (6, 9, 19, 0), "sea2": (10, 14, 24, 0), "sea3": (18, 19, 28, 0), "shore": (9, 10, 10, 6), "pier": (13, 9, 10, 6), "pier2": (21, 15, 13, 3), "grass": (9, 14, 10, 4), "sail": (30, 28, 25, 3), **BAR}
    c = Canvas(colors, [
        ["sky1", "sky2", "star", "sky3"], ["sky2", "sky3", "sky4", "hill"], ["sky3", "wall1", "roof", "window"], ["hill", "wall2", "roof", "window"],
        ["sea1", "sea2", "sea3", "window"], ["sea1", "pier", "pier2", "sea2"], ["sea1", "pier", "sail", "roof"], ["bar", "say", "key", "bar3"]], 4)
    c.bands(0, 92, ["sky1", "sky2", "sky2", "sky3", "sky3", "sky4"])
    for _ in range(34): c.dot(c.r.randrange(W), c.r.randrange(38), "star")
    for x in range(W): c.rect(x, int(72 + 7 * math.sin(x / 26 + 4) + 2 * math.sin(x / 9)), 1, 30, "hill")
    x = -3
    while x < W: # the town across the water
        w, h = 9 + c.r.randrange(8), 9 + c.r.randrange(9); k = c.r.choice(["wall1", "wall2"]); top = 96 - h
        c.rect(x, top, w, h, k); c.poly([(x - 1, top), (x + w // 2, top - 5 - c.r.randrange(3)), (x + w, top)], "roof")
        for yy in range(top + 2, 93, 5):
            for xx in range(x + 2, x + w - 2, 4):
                if c.r.random() < .6: c.rect(xx, yy, 2, 2, "window")
        x += w + c.r.randrange(2)
    c.rect(110, 68, 9, 28, "wall1"); c.poly([(108, 68), (114, 56), (120, 68)], "roof"); c.rect(113, 71, 3, 4, "window"); c.rect(113, 80, 2, 3, "window") # the bell tower
    c.rect(0, 96, W, 40, "sea1")
    for y in range(96, 136):
        for x in range(W):
            f = (y - 96) / 40
            if (y * 5 + int(4 * math.sin(x / 7 + y))) % 7 < 2 and c.r.random() < .8 - f * .3: c.dot(x, y, "sea2")
            if y % 4 == 1 and c.r.random() < .14: c.dot(x, y, "sea3"); c.dot(x + 1, y, "sea3")
    for x in range(4, W, 9): # windows in the water
        for y in range(98, 98 + c.r.randrange(4, 14), 2):
            if c.r.random() < .7: c.dot(x + c.r.randrange(2), y, "window")
    # a small sailing boat, and the pier in front
    c.poly([(26, 116), (52, 116), (48, 121), (30, 121)], "pier"); c.rect(38, 98, 1, 18, "pier"); c.poly([(40, 99), (40, 114), (51, 114)], "sail"); c.poly([(37, 101), (37, 114), (29, 114)], "sail"); c.line(27, 116, 51, 116, "roof")
    c.rect(0, 130, W, 6, "pier"); c.rect(0, 129, W, 2, "pier2")
    for x in range(3, W, 16): c.line(x, 131, x, 135, "sea1"); c.rect(x + 5, 124, 2, 6, "pier")
    c.rect(0, 124, W, 1, "pier2")
    bar(c, [("<>", "WALK"), ("A", "LAUNCH")])
    big = ["...22...", "..2112..", ".211112.", ".211112.", "..2112..", "...22...", "........", "........"]
    small = ["........", "...2....", "..212...", "...2....", "........", "........", "........", "........"]
    dust = ["........", "........", "........", "...2....", "........", "........", "........", "........"]
    rocket = ["...1....", "...1....", "...2....", "..2.....", "...3....", "........", "........", "........"]
    person = ["...11...", "..1111..", "..1111..", "...11...", "..2222..", ".222222.", ".222222.", ".222222.", "..2222..", "..3333..", "..3333..", "..3..3.."]
    child = ["...33...", "..3113..", "..1111..", "...22...", "..2222..", "..2222..", "..3..3.."]
    data = b"".join(map(sprite, [p + ["........"] * 8 for p in (big, small, dust, rocket)] + [person, child]))
    burst = lambda a, b: [(0, 0, 0, 0), (*a, 0x90), (*b, 0x70), (*b, 0x40)]
    obj = [burst((31, 27, 17), (31, 16, 5)), burst((31, 20, 24), (31, 6, 12)), burst((20, 31, 27), (5, 26, 22)), burst((26, 23, 31), (17, 11, 31)),
           [(0, 0, 0, 0), (27, 19, 15, 3), (19, 8, 10, 6), (6, 6, 11, 6)]]
    second = [[0, 0x40, 0x30, 0x10]] * 4 + [[15] * 4]
    grow = [28 * (1 - (1 - t / 31) ** 2.6) for t in range(32)] # how far a spark has flown: straight, on a slant, and fallen
    spread = bytes(round(g) for g in grow) + bytes(round(g * .7) for g in grow) + bytes(round(14 * (t / 31) ** 2) for t in range(32))
    return c, data, obj, (40, 42, 74), None, second, {"spread.bin": spread}

def lanterns():
    colors = {
        "sky1": (8, 9, 19, 0), "sky2": (13, 13, 24, 0), "star": (30, 30, 29, 0x10), "tile1": (12, 9, 14, 1), "tile2": (19, 12, 16, 1), "tile3": (26, 17, 18, 1),
        "cream1": (29, 25, 19, 0), "cream2": (23, 18, 15, 0), "blue1": (18, 22, 25, 0), "blue2": (12, 15, 20, 0), "rose1": (28, 20, 18, 0), "rose2": (21, 13, 14, 0),
        "timber": (9, 6, 7, 3), "window": (31, 24, 11, 0x20), "door": (15, 9, 8, 2),
        "road1": (15, 14, 17, 0), "road2": (20, 18, 20, 0), "road3": (25, 23, 23, 0), "road0": (9, 9, 12, 0), **BAR}
    c = Canvas(colors, [
        ["sky1", "sky2", "star", "timber"], ["tile1", "tile2", "tile3", "sky2"], ["cream1", "cream2", "timber", "window"], ["blue1", "blue2", "timber", "window"],
        ["rose1", "rose2", "timber", "window"], ["road0", "road1", "road2", "road3"], ["sky2", "tile1", "timber", "rose2"], ["bar", "say", "key", "bar3"]], 21)
    c.bands(0, 56, ["sky1", "sky1", "sky2", "sky2"])
    for _ in range(40): c.dot(c.r.randrange(W), c.r.randrange(30), "star")
    def roof(x0, x1, top, bottom, lean):
        for y in range(top, bottom):
            f = (y - top) / (bottom - top); a, b = int(x0 + lean * (1 - f)), int(x1 - lean * (1 - f))
            for x in range(a, b):
                row, col = (y - top) // 4, (x + ((y - top) // 4 % 2) * 3) % 6
                k = "tile1" if (y - top) % 4 == 3 or col == 0 and (y - top) % 4 > 0 else "tile3" if (y - top) % 4 == 0 and col in (2, 3) else "tile2"
                c.dot(x, y, k)
        c.rect(x0 - 1, bottom, x1 - x0 + 2, 2, "tile1")
    def house(x0, x1, top, wall, windows, door=None):
        a, b = wall + "1", wall + "2"
        c.rect(x0, top, x1 - x0, 112 - top, a)
        c.rect(x0, top, x1 - x0, 3, b)
        for y in range(top, 112): # a little weather
            for x in range(x0, x1):
                if c.r.random() < .05 + .25 * max(0, (y - 100) / 12): c.dot(x, y, b)
        for x in (x0, x1 - 2): c.rect(x, top, 2, 112 - top, "timber")
        c.rect(x0, 80, x1 - x0, 2, "timber")
        for k, (x, y) in enumerate(windows): # someone is awake behind every other one
            c.rect(x - 1, y - 1, 12, 14, "timber"); c.rect(x, y, 10, 12, b if k % 2 else "window"); c.rect(x + 4, y, 1, 12, "timber"); c.rect(x, y + 5, 10, 1, "timber")
            c.rect(x - 2, y + 13, 14, 1, b)
        if door:
            c.rect(door - 1, 88, 14, 24, "timber"); c.rect(door, 90, 12, 22, b); c.rect(door + 1, 91, 10, 6, "window"); c.rect(door + 6, 91, 1, 21, "timber"); c.rect(door + 9, 102, 1, 2, "window")
    house(0, 56, 56, "cream", ((8, 62), (24, 62), (40, 62), (36, 90)), 8)
    house(56, 104, 48, "rose", ((64, 54), (80, 54), (64, 88)), 84)
    house(104, 160, 56, "blue", ((112, 62), (128, 62), (144, 62), (112, 90), (128, 90)), 144)
    roof(56, 104, 24, 48, 10); roof(-8, 58, 32, 56, 12); roof(102, 168, 32, 56, 12)
    c.rect(88, 16, 8, 14, "tile1"); c.rect(87, 15, 10, 2, "tile2") # a chimney, with a cat beside it
    cat = [".#..#.......", ".####.......", ".####....#..", "..#####...#.", "..######..#.", "..########..", "..#.##.##..."]
    c.stamp(cat, 70, 17, {"#": "timber"})
    c.rect(0, 112, W, 24, "road1") # cobbles, larger near you
    y = 112
    for rowh, colw in ((3, 6), (3, 7), (4, 8), (4, 9), (5, 10), (5, 12)):
        shift = c.r.randrange(colw)
        for x in range(-shift, W, colw):
            k = c.r.choice(["road1", "road2", "road2", "road3"])
            c.rect(x, y, colw - 1, rowh - 1, k); c.rect(x + colw - 1, y, 1, rowh, "road0")
            if x > 0: c.dot(x, y, "road0"); c.dot(x + colw - 2, y + rowh - 2, "road0")
        c.rect(0, y + rowh - 1, W, 1, "road0"); y += rowh
    for x in range(W): # the wire that the lanterns hang from
        y = 35 + 8 * (1 - abs(1 - 2 * ((x / 80) % 1)) ** 2)
        c.dot(x, y, "timber" if c.at(x, y) in ("sky1", "sky2") else "tile1")
    bar(c, [("<>", "WALK"), ("A", "LIGHT A LANTERN")])
    lamp = [".......33.......", "......3333......", "....33333333....", "...1112112111...", "..111121121111..", ".11111211211111.", ".11111211211111.", ".11111211211111.",
            ".11111211211111.", "..111121121111..", "...1112112111...", "....33333333....", "......2222......", ".......22.......", ".......22.......", "........2......."]
    head = ["....3333....", "..33333333..", ".3333333333.", "...112211...", "...121121...", "...111111...", "....1111...."]
    coat = ["...222222...", "..22222222..", "..22222222..", "..22222222..", "..12222221..", "...222222...", "..22222222..", "..22222222..", ".2222222222."]
    stand = head + coat + ["...33..33...", "...33..33...", "...33..33..."]
    step = head + coat + ["...33...33..", "..33....33..", "..33....333."]
    pole = ["...1....", "..121...", "...1...."] + ["...3...."] * 21
    data = sprite(lamp) + b"".join(sprite([r.ljust(16, ".") for r in p], 32) for p in (stand, step)) + sprite(pole, 32)
    paper = lambda a, b: [(0, 0, 0, 0), (*a, 0xA0), (*b, 0x80), (9, 6, 7, 0)]
    obj = [paper((31, 13, 8), (26, 6, 6)), paper((31, 23, 8), (27, 15, 5)), paper((13, 28, 14), (7, 20, 10)), paper((13, 20, 31), (8, 12, 27)), paper((30, 14, 27), (22, 8, 20)),
           [(0, 0, 0, 0), (30, 22, 16, 2), (12, 19, 20, 5), (8, 7, 13, 5)], [(0, 0, 0, 0), (31, 27, 12, 0x80), (31, 18, 5, 0x90), (15, 10, 8, 2)],
           [(0, 0, 0, 0), (17, 14, 17, 0), (13, 10, 14, 0), (9, 6, 7, 0)]] # the last one is a lantern that is out
    return c, data, obj, (42, 44, 76)

def sunset():
    colors = {
        "sky1": (18, 23, 31, 0), "sky2": (24, 26, 31, 0), "sky3": (31, 29, 28, 0), "star": (27, 29, 31, 0), "cloud1": (31, 31, 30, 0), "cloud2": (26, 25, 28, 0),
        "sea1": (9, 16, 25, 0), "sea2": (14, 21, 28, 0), "sea3": (22, 27, 30, 0), "glint": (31, 27, 19, 0), "none": (0, 0, 0, 0),
        "rock1": (12, 10, 13, 5), "rock2": (19, 16, 17, 4), "rock3": (26, 23, 21, 3), "grass1": (9, 16, 9, 2), "grass2": (15, 23, 10, 1),
        "white": (31, 30, 28, 2), "red": (27, 9, 8, 3), "shade": (20, 19, 23, 3), "wood": (13, 8, 7, 4), **BAR}
    c = Canvas(colors, [
        ["sky1", "sky2", "cloud1", "star"], ["sky2", "sky3", "cloud1", "cloud2"], ["none", "sea1", "sea2", "sea3"], ["none", "sea1", "sea2", "glint"],
        ["sky2", "white", "red", "shade"], ["sky3", "grass1", "grass2", "rock2"], ["sea1", "rock1", "rock2", "rock3"], ["bar", "say", "key", "bar3"]], 12)
    c.over = {2, 3}
    c.bands(0, 88, ["sky1", "sky2", "sky2", "sky2", "sky2", "sky3", "sky3"])
    for _ in range(44): c.dot(c.r.randrange(W), c.r.randrange(34), "star")
    for cx, cy, n in ((38, 22, 6), (92, 12, 5), (74, 50, 7), (12, 58, 5), (106, 62, 6), (150, 8, 4)): # clouds with flat feet
        for k in range(n):
            r = 3 + 4 * math.sin(math.pi * (k + .7) / (n + .4)); x = cx + (k - n / 2) * 6
            for y in range(int(cy - r), cy + 1):
                w = math.sqrt(max(0, r * r - (y - cy) ** 2)) * 1.5
                for xx in range(int(x - w), int(x + w) + 1): c.dot(xx, y, "cloud1" if y < cy - 1 else "cloud2")
        c.rect(int(cx - n * 3 - 6), cy + 1, n * 6 + 8, 1, "cloud2")
    c.rect(0, 88, W, 48, "sea1")
    for y in range(88, 136):
        f = (y - 88) / 48
        for x in range(W):
            wave = math.sin(x / (3 + 7 * f) + 2.1 * math.sin(y * 1.7) + y * 2.3)
            if wave > .55 + .2 * f: c.dot(x, y, "sea2")
            if wave > .95 and (y % 3 == 0 or f < .2): c.dot(x, y, "sea3")
            if abs(x - 52) < 5 + 17 * f and wave > .30 + .55 * abs(x - 52) / (5 + 17 * f): c.dot(x, y, "glint")
    c.rect(0, 88, W, 1, "sea3"); c.rect(47, 88, 11, 1, "glint")
    # the cliff
    edge = [(108, 136), (112, 122), (110, 112), (118, 102), (117, 92), (124, 84), (134, 80), (148, 79), (160, 76), (160, 136)]
    c.poly(edge, "rock2")
    for y in range(80, 136):
        for x in range(106, W):
            if c.at(x, y) == "rock2":
                n = math.sin(x / 3.1 + 2 * math.sin(y / 5)) + .8 * math.sin(y / 2.7 + x / 9)
                c.dot(x, y, "rock1" if n > .55 else "rock3" if n < -.9 else "rock2")
    for x in range(120, W): # grass on top
        top = next((y for y in range(70, 136) if c.at(x, y) in ("rock1", "rock2", "rock3")), 90)
        deep = 4 + c.r.randrange(4)
        c.rect(x, top - 1, 1, deep, "grass1"); c.rect(x, top - 1 - c.r.randrange(2), 1, 2, "grass2")
    for x in range(104, 118): # foam
        if c.at(x, 133) not in ("rock1", "rock2", "rock3"): c.dot(x, 128 + (x * 5) % 7, "sea3")
    # the lighthouse, standing on tiles 17 and 18
    for y in range(36, 80):
        half = 4.6 + (y - 36) / 44 * 2.6
        for x in range(int(144 - half), int(144 + half) + 1):
            c.dot(x, y, "red" if (y - 36) // 9 % 2 else "white")
            if x > 144 + half * .35: c.dot(x, y, "shade" if (y - 36) // 9 % 2 == 0 else "red")
    c.rect(138, 34, 13, 2, "red"); c.rect(140, 25, 9, 9, "shade"); c.poly([(138, 25), (144, 17), (150, 25)], "red")
    c.rect(143, 66, 3, 7, "shade"); c.rect(143, 48, 2, 3, "shade")
    # a boat on its way home
    c.poly([(16, 116), (40, 116), (36, 122), (20, 122)], "rock1"); c.line(17, 116, 39, 116, "rock3"); c.rect(27, 97, 1, 19, "rock1")
    c.poly([(29, 98), (29, 114), (39, 114)], "rock3"); c.poly([(26, 100), (26, 114), (18, 114)], "rock3")
    bar(c, [("<>", "TIME"), ("A", "LIGHTHOUSE")])
    rows = []
    for y in range(24):
        half = math.sqrt(max(0, 132 - (y - 11.5) ** 2)); rows.append("".join("." if abs(x - 11.5) > half else "1" for x in range(24)))
    lamp = ["........", ".111111.", "11222211", "11222211", "11222211", ".111111."]
    gull = ["33...33.", "..3.3...", "...3...."]
    flap = ["...3....", "..333...", "33...33."]
    data = sprite(rows, 32) + sprite(lamp) + sprite(gull) + sprite(flap)
    obj = [[(0, 0, 0, 0), (31, 29, 18, 0), (31, 24, 11, 0), (31, 20, 8, 0)], [(0, 0, 0, 0), (31, 30, 20, 0), (31, 26, 12, 0), (12, 12, 16, 0)]]
    return c, data, obj, (255, 255, 255)

if __name__ == "__main__":
    for name in sys.argv[1:] or ["campfire", "fireflies", "fireworks", "lanterns", "sunset"]:
        print(name); c, *rest = globals()[name]()
        write(name, c, *rest)
