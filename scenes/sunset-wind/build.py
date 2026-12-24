# SPDX-License-Identifier: GPL-3.0-only
# sunset-wind.gbc: the 1 MB sunset's pictures, this program, and the wind (16 sets of tiles x 48 pictures x 240 tiles)
code = open('program/code.gbc', 'rb').read()
TITLE = 47 * 0x4000
if any(v not in (0, 255) for v in code[0x4000:TITLE] + code[TITLE + 0x2800:]): raise SystemExit('the program has to fit into bank 0, the title into the first 10 KB of bank 47')
sunset = open('../../baked/sunset-water/sunset.gbc', 'rb').read()
rom = bytearray(0x400000)
rom[:0x100000] = sunset
rom[:0x4000] = code[:0x4000]
rom[TITLE:TITLE + 0x2800] = code[TITLE:TITLE + 0x2800]
rom[TITLE + 0x2800:TITLE + 0x2800 + 6120] = open('../title/baked/wind.tiles', 'rb').read()
rom[240 * 0x4000:242 * 0x4000] = sunset[48 * 0x4000:50 * 0x4000]  # the light coming up out of the dark
looks = open('../title/baked/wind.looks', 'rb').read()
rom[242 * 0x4000:242 * 0x4000 + 7 * 2336] = looks[:7 * 2336]
rom[243 * 0x4000:243 * 0x4000 + 4 * 2336] = looks[7 * 2336:]
rom[0x134:0x150] = sunset[0x134:0x150]
for i, c in enumerate(b'SUNSETWIND\0\0\0\0\0'): rom[0x134 + i] = c
for g in range(16):
    w = open(f'wind/{g}.wind', 'rb').read()
    for t in range(48):  # four pictures in a bank, 12 banks for a set
        at = (48 + g * 12 + (t >> 2)) * 0x4000 + (t & 3) * 3840
        rom[at:at + 3840] = w[t * 3840:t * 3840 + 3840]
rom[0x148] = 7
c = 0
for i in range(0x134, 0x14D): c = (c - rom[i] - 1) & 255
rom[0x14D] = c
rom[0x14E] = rom[0x14F] = 0
s = sum(rom) & 65535
rom[0x14E], rom[0x14F] = s >> 8, s & 255
open('sunset-wind.gbc', 'wb').write(rom)
print('sunset-wind.gbc, the program ends at', hex(max(i for i in range(0x4000) if code[i] not in (0, 255))))
