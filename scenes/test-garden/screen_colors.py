#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""What the Chromatic's screen is sent, from raw pictures.

python3 screen_colors.py plain.rgb lit.rgb out.mp4 [first] [count]
  plain.rgb, lit.rgb: rgb24, 160x144, 60 a second, as `run` writes them (8 bits holding 6-bit steps)
Top row: color correction off. Bottom row: color correction on.
correct() is the integer matrix in the Chromatic's video pipeline (>>8, clamp at 63), widened from 5 to 6 bits
in; when the sixth bit is 0 it gives the same result as the 5-bit version it replaces. Frame blending is not modeled.
"""
import sys, subprocess
import numpy as np

def correct(p):                         # p: 6-bit steps, uint8, last axis r g b
    r, g, b = [p[..., i].astype(np.int32) for i in range(3)]
    R = np.maximum(r*216 + g*30 - b*25, 0) >> 8
    G = (r*39 + g*137 + b*24) >> 8
    B = (r*21 + g*24 + b*125) >> 8
    return np.minimum(np.stack([R, G, B], -1), 63).astype(np.uint8)

def show(p): return ((p << 2) | (p >> 4)).astype(np.uint8)   # 6-bit step to 8 bits
def big(p): return np.repeat(np.repeat(p, 3, 0), 3, 1)

def main():
    if len(sys.argv) < 4:
        sys.exit('usage: screen_colors.py plain.rgb lit.rgb out.mp4 [first] [count]')
    a, b, out = sys.argv[1:4]
    first = int(sys.argv[4]) if len(sys.argv) > 4 else 0
    A = np.memmap(a, np.uint8, 'r').reshape(-1, 144, 160, 3); B = np.memmap(b, np.uint8, 'r').reshape(-1, 144, 160, 3)
    n = min(len(A), len(B)) - first
    if len(sys.argv) > 5: n = min(n, int(sys.argv[5]))
    W, H = 990, 894
    ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', '60', '-i', '-',
        '-c:v', 'libx264', '-preset', 'fast', '-crf', '15', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
    f = np.full((H, W, 3), (16, 16, 20), np.uint8)
    broken = False
    try:
        for i in range(first, first + n):
            for x, src in ((10, A), (500, B)):
                p = src[i] >> 2
                f[10:442, x:x+480] = big(show(p)); f[452:884, x:x+480] = big(show(correct(p)))
            ff.stdin.write(f.tobytes())
    except BrokenPipeError:
        broken = True
    finally:
        try:
            ff.stdin.close()
        except BrokenPipeError:
            broken = True
        rc = ff.wait()
    if rc != 0:
        sys.exit(f'ffmpeg exited with status {rc}')
    if broken:
        sys.exit('ffmpeg closed stdin early')

if __name__ == '__main__': main()
