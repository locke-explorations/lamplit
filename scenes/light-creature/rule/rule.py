# SPDX-License-Identifier: GPL-3.0-only
# The rule on a PC, byte for byte what the Game Boy works out. It is a Lenia: "Lenia - Biology of Artificial Life", Bert Wang-Chak Chan, 2019.
# A field of light, 32 x 32 cells of 0 to 63, joined at its edges. In every step a cell looks at the light around it, weighted by a ring
# (light in the ring counts, light close by counts against it). If that is near the right amount the cell grows, otherwise it fades.
# Made small for the console: the sum looks at one cell in four, and the ring is a square of 7 x 7 minus a square of 3 x 3.
import json, os
import numpy as np
from numba import njit, prange
HERE = os.path.dirname(os.path.abspath(__file__)); FAR = 9999
def load(f=os.path.join(HERE, '../species.json')): return json.load(open(f))
def tables(sp):
    """per square: its weight times the sum, in bytes. Growth for every sum. And a start value that puts "may grow" exactly at 128 and up"""
    hw, w = sp['rings'], sp['weights']; f = sp['scale'] / (sum(wi * (2 * a + 1) ** 2 for wi, a in zip(w, hw)) * 63); x = np.arange(256)
    t = np.array([np.round(x * f * wi) for wi in w]).astype(np.int64)
    grow = lambda off: np.round((np.clip(1 - ((x - off) / sp['scale'] - sp['mu']) ** 2 / (9 * sp['sigma'] ** 2), 0, None) ** 4 * 2 - 1) / sp['T'] * 63).astype(np.int64)
    off = 168 - int(np.argmax(grow(40) > 0)); G = grow(off)
    if not (G[127] <= 0 < G[128] and abs(G).max() <= 11): raise ValueError('growth out of range')
    return t, G, off
@njit(cache=True)
def step(A, hw, t, G, off, st):   # st: largest square sum, smallest and largest weighted sum seen. They have to fit into a byte
    K = np.zeros((3, 16, 16), np.int64); U = np.zeros((16, 16), np.int64)
    for k in range(3):
        a = hw[k]
        for y in range(16):
            s = 0
            for i in range(-a, a + 1): s += A[2 * y, 2 * (i & 15)]
            for x in range(16):
                st[0] = max(st[0], s); K[k, y, x] = t[k, s & 255]; s += A[2 * y, 2 * ((x + a + 1) & 15)] - A[2 * y, 2 * ((x - a) & 15)]
    for y in range(16):
        for x in range(16):
            s = off
            for k in range(3):
                for i in range(-hw[k], hw[k] + 1): s += K[k, (y + i) & 15, x]
            st[1] = min(st[1], s); st[2] = max(st[2], s); U[y, x] = s & 255
    for y in range(32):
        r = y >> 1; r1 = (r + 1) & 15
        for x in range(32):
            q = x >> 1; q1 = (q + 1) & 15
            if y & 1: a = (U[r, q] + U[r1, q]) >> 1; b = (U[r, q1] + U[r1, q1]) >> 1
            else: a = U[r, q]; b = U[r, q1]
            A[y, x] = min(63, max(0, A[y, x] + G[(a + b) >> 1 if x & 1 else a]))
@njit(cache=True)
def follow(A, c):   # c: the middle in the cells (x, y) and in the picture (x, y). It goes one on when two more columns or rows show on that side
    for ax in (0, 1):
        d = 0
        for i in range(1, 14):
            for sg in (1, -1):
                k = (c[ax] + sg * i) & 31
                for j in range(32):
                    if (A[j, k] if ax == 0 else A[k, j]) >= 6: d += sg; break
        s = 1 if d >= 2 else -1 if d <= -2 else 0; c[ax] = (c[ax] + s) & 31; c[ax + 2] += s
@njit(cache=True)
def walls(A, c, left, right, ramp):   # soft walls: cells there lose a little light in every step
    for side in (0, 1):
        d = right - c[2] if side else c[2] - left
        if d <= 16:
            for i in range(len(ramp)):
                k = (c[0] + max(d, 0) + i if side else c[0] - max(d, 0) - i) & 31
                for j in range(32): A[j, k] = max(0, A[j, k] - ramp[i])
@njit(cache=True)
def mirror(A, c, ax):   # its exact mirror image, left-right or up-down, around its middle
    for i in range(1, 16):
        a = (c[ax] + i) & 31; b = (c[ax] - i) & 31
        for j in range(32):
            if ax == 0: q = A[j, a]; A[j, a] = A[j, b]; A[j, b] = q
            else: q = A[a, j]; A[a, j] = A[b, j]; A[b, j] = q
@njit(cache=True)
def bite(A, c, dx, dy):   # a corner of its back is gone
    for y in range(10):
        for x in range(10): A[(c[1] + 9 - y if dy < 0 else c[1] + y - 9) & 31, (c[0] + 9 - x if dx < 0 else c[0] + x - 9) & 31] = 0
@njit(cache=True)
def sparks(A, over):   # grown over everything: in every step another half of its cells goes out
    s = 0xAC00 | over
    for y in range(32):
        for x in range(32):
            if s & 1: A[y, x] = 0; s = s >> 1 ^ 0xB400
            else: s >>= 1
@njit(cache=True)
def egg(seed, A):   # 14 x 14 random sparks out of a 16-bit number
    s = seed; A[:] = 0
    for y in range(14):
        for x in range(14):
            for _ in range(5): b = s & 1; s >>= 1; s ^= 0xB400 * b
            A[9 + y, 9 + x] = (s & 63) if (s >> 8) & 1 else 0
@njit(cache=True)
def life(A, c, hw, t, G, off, room, ramp, n, age, every, what, s):
    """how many steps it lives between room = left, right, top, deep. every: how often something happens to it, one of the first `what` of bite, mirror"""
    st = np.array([0, 999, -999]); dx = dy = 0; bites = 0; way = 0; x0 = x1 = c[2]; y0 = y1 = c[3]
    for k in range(n):
        ox, oy = c[2], c[3]; step(A, hw, t, G, off, st); follow(A, c); age += 1
        if c[2] != ox: dx = c[2] - ox
        if c[3] != oy: dy = c[3] - oy
        if age > 60:
            if (c[3] <= room[2] and dy < 0) or (c[3] >= room[3] and dy > 0): mirror(A, c, 1); dy = -dy
            walls(A, c, room[0], room[1], ramp)
        if every and k % every == every - 1:
            s = (s * 1103515245 + 12345) & 0x7fffffff; w = (s >> 16) % what
            if w == 0: bite(A, c, dx, dy); bites += 1
            elif w == 1: mirror(A, c, 0); dx = -dx
            else: mirror(A, c, 1); dy = -dy
        way += abs(c[2] - ox) + abs(c[3] - oy); x0 = min(x0, c[2]); x1 = max(x1, c[2]); y0 = min(y0, c[3]); y1 = max(y1, c[3])
        if k % 8 == 0 and not 500 <= A.sum() <= 8000: return k, bites                 # gone, or grown over everything
        if k % 64 == 63:
            if way < 24 and k > 150: return k - 64, bites                            # it only sits there
            way = 0
        if k % 512 == 511:
            if not every and (x1 - x0 < 50 or y1 - y0 < 50): return k - 256, bites   # it doesn't get around
            x0 = x1 = c[2]; y0 = y1 = c[3]
    return n, bites
@njit(parallel=True, cache=True)
def eggs(seeds, start, hw, t, G, off, room, ramp, n, out):
    for i in prange(len(seeds)): A = np.zeros((32, 32), np.int64); egg(seeds[i], A); c = np.array([16, 16, start[0], start[1]]); out[i], _ = life(A, c, hw, t, G, off, room, ramp, n, 0, 0, 1, 1)
@njit(cache=True)
def middle(a):
    r = np.zeros(2, np.int64)
    for ax in (0, 1):
        re = 0.; im = 0.
        for y in range(32): m = a[y].sum() if ax else a[:, y].sum(); re += m * np.cos(np.pi * y / 16); im += m * np.sin(np.pi * y / 16)
        r[ax] = int(np.arctan2(im, re) * 16 / np.pi + 32.5) & 31
    return r
@njit(parallel=True, cache=True)
def grown(A0, hw, t, G, off, room, ramp, n, every, what, out):   # out: life and bites of a grown one, from many places in all four directions
    for i in prange(len(out)):
        A = A0.copy(); m = middle(A); c = np.array([m[0], m[1], room[0] + 20 + (i * 37) % (room[1] - room[0] - 40), (i * 23) % 100])
        if i & 1: mirror(A, c, 0)
        if i & 2: mirror(A, c, 1)
        out[i, 0], out[i, 1] = life(A, c, hw, t, G, off, room, ramp, n, 99, every, what, i * 7919 + 13)
def parts(sp): t, G, off = tables(sp); return np.array(sp['rings']), t, G, off
def room(sp): return np.array([sp['left'], sp['right'], sp['top'], sp['deep']])
