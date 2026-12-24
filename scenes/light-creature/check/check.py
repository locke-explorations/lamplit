# SPDX-License-Identifier: GPL-3.0-only
# The cartridge in SameBoy against the rule on the PC: all 1,024 cells and the creature's place after every step. python3 check.py steps [keys]
# keys: "from:to:A,from:to:LEFT" in refreshes. Needs ./steps, built from steps.c with SameBoy's core, and BOOT=/path/to/cgb_boot.bin
import subprocess, sys
sys.path.insert(0, '../rule')
from rule import *
sp = load(); steps, keys = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else ''
print(subprocess.run(['./steps', '../light-creature.gbc', steps, 'steps.bin', keys], capture_output=True, text=True).stdout.strip())
b = np.fromfile('steps.bin', np.uint8).reshape(-1, 1032); cells = b[:, :1024].reshape(-1, 32, 32) & 63; when = b[:, 1028].astype(int) | b[:, 1029].astype(int) << 8
print('refreshes a step (0, 1, 2 ...):', np.bincount(np.diff(when) % 65536)[:12]); hw, t, G, off = parts(sp); r = room(sp); ramp = np.array(sp['walls']); st = np.array([0, 999, -999])
def born(i): A = np.zeros((32, 32), np.int64); egg(sp['eggs'][i % len(sp['eggs'])], A); return A, np.array([16, 16, *sp['start']])
n = age = over = dx = dy = 0; A, c = born(0); buttons = mirrors = 0; eggs_at = []
for k in range(len(b)):
    x, y = c[2], c[3]; step(A, hw, t, G, off, st); follow(A, c); age += 1; over = over + 1 if over > 2 or (A.max(1) >= 6).sum() > 22 else 0; dx = c[2] - x or dx; dy = c[3] - y or dy
    if age > 60:
        if (c[3] <= r[2] and dy < 0) or (c[3] >= r[3] and dy > 0): mirror(A, c, 1); dy = -dy; mirrors += 1
        walls(A, c, r[0], r[1], ramp)
    before = A.copy()
    if over > 2: sparks(A, over)
    if (cells[k] != A).any():   # a button, or a new egg
        for what in range(4):
            B, d = before.copy(), c
            if what == 0: bite(B, c, dx, dy)
            elif what < 3: mirror(B, c, what - 1)
            else: B, d = born(n + 1); step(B, hw, t, G, off, st); follow(B, d)
            if over > 2 and what < 3: sparks(B, over)
            if (cells[k] == B).all(): break
        else: sys.exit(f'step {k}: {(cells[k] != A).sum()} cells differ')
        A, c = B, d
        if what == 1: dx = -dx
        if what == 2: dy = -dy
        if what == 3: n += 1; age = 1; over = 0; dx, dy = c[2] - sp['start'][0], c[3] - sp['start'][1]; eggs_at.append(k)
        else: buttons += 1
    if (b[k, 1024:1028] != c % 256).any(): sys.exit(f'step {k}: the place differs')
print(f'all {len(b)} steps the same. {mirrors} turns out of sight, {buttons} buttons, new eggs at {eggs_at}')
