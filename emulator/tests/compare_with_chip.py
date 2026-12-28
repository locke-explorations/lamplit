# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""SameBoy's own run of a cartridge against the simulated chip's own run of the same cartridge, picture by picture.

python3 compare_with_chip.py chip.bin emulator.bin first
  chip.bin      written by ../../chip/sim/tb_gb.cpp
  emulator.bin  written by test_timing (its fifth argument)
  first         the first picture to compare, in the chip's count: the one where the light goes on
The chip gives no pixels for the first picture after the LCD comes on, so its records are two ahead."""
import os, sys
import numpy as np
CHIP, EMU, PLAIN, LABELS = 138376, 138372, 69120, 69120 + 69120
if len(sys.argv) != 4:
    sys.exit(f'usage: python3 {sys.argv[0]} chip.bin emulator.bin first')
first = int(sys.argv[3])
if first < 2:
    sys.exit(f'first must be at least 2 (got {first})')
c = np.fromfile(sys.argv[1], np.uint8); c = c[:len(c) // CHIP * CHIP].reshape(-1, CHIP)
emu_size = os.path.getsize(sys.argv[2])
if emu_size == 0 or emu_size % EMU != 0:
    sys.exit(f'{sys.argv[2]}: size {emu_size} is not a positive multiple of {EMU}')
s = np.memmap(sys.argv[2], np.uint8, 'r').reshape(-1, EMU)
if len(c) - 2 > len(s):
    sys.exit(f'{sys.argv[2]} has {len(s)} pictures, need at least {len(c) - 2}')
n = drawn = lit = 0
for i in range(first, len(c)):
    n += 1
    drawn += bool((c[i, PLAIN:LABELS] != s[i - 2, :69120]).any())
    lit += bool((c[i, :PLAIN] != s[i - 2, 69252:]).any())
print(f'{n} pictures from the light going on, {drawn} drawn differently, {lit} lit differently')
sys.exit(bool(drawn or lit or not n))
