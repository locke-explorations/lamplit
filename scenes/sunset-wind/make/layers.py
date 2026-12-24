# SPDX-License-Identifier: GPL-3.0-only
# Reads work/layers.bin (written by layers.js) and lights a picture with the same engine as the emulator and the chip
import ctypes as C, os, subprocess
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.path.join(HERE, 'work'); LIB = os.path.join(WORK, 'engine.so')
SIZE = 46080 + 23040 + 132 + 432 + 92160
if not os.path.exists(LIB): os.makedirs(WORK, exist_ok=True); subprocess.run(['cc', '-O2', '-shared', '-fPIC', '-o', LIB, os.path.join(HERE, 'engine.c'), '-lm'], check=True)
L = C.CDLL(LIB); L.mk.restype = C.c_void_p; H = C.c_void_p(L.mk())
P = lambda a: None if a is None else a.ctypes.data_as(C.c_void_p)
class Hours:
    """[hour] -> colors (15 bits), marks (does it glow or block light), air (light on every line), lit (what the emulator showed)"""
    def __init__(s): s.m = np.memmap(os.path.join(WORK, 'layers.bin'), np.uint8, 'r').reshape(-1, SIZE)
    def __getitem__(s, i):
        r = np.array(s.m[i]); px = r[:46080].view(np.uint16).reshape(144, 160); lab = r[46080:69120].reshape(144, 160); tab = r[69120:69252]
        mark = np.where(lab & 64, tab[lab & 63] if tab[131] & 2 else tab[64 + (lab & 63)], tab[64 + (lab & 63)]).astype(np.uint8)
        return px, mark, r[69252:69684], r[69684:].reshape(144, 160, 4)[:, :, :3]
def light(px, mark, air, add=None):
    out = np.zeros((144, 160, 3), np.uint8); L.lit(H, P(np.ascontiguousarray(px)), P(np.ascontiguousarray(mark)), P(np.ascontiguousarray(air)), P(add), P(out)); return out  # 0 to 63
