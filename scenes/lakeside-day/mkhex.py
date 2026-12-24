# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Makes light_demo.hex, the start content of the demo's 32 KB work memory, from glow1.gbc.

Lower 16 KB: the Game Boy's own work memory, zero.
Upper 16 KB: the game's bytes 0x0000-0x1FFF, then 0x4000-0x5FFF. The chip reads them at address
{1, A14, A12..A0} (gb.v, g_wram_demo), and everything glow1.gbc uses lies in those two ranges.

usage: python3 mkhex.py glow1.gbc light_demo.hex
"""
import sys
rom = open(sys.argv[1], 'rb').read()
assert len(rom) == 32768
for lo, hi in ((0x2000, 0x4000), (0x6000, 0x8000)):
    left = {v for v in rom[lo:hi]}
    assert left <= {0x00, 0xFF}, f'bytes in use at {lo:#x}-{hi:#x}: they would be lost'
data = bytes(16384) + rom[0x0000:0x2000] + rom[0x4000:0x6000]
open(sys.argv[2], 'w').write(''.join(f'{b:02x}\n' for b in data))
