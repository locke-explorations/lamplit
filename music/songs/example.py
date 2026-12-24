# SPDX-License-Identifier: MIT
"""A small example to change: eight bars in A minor that go around in 15 seconds. The way there is part 0, the way back part 1."""
from composer import HALF, QUARTER, THIN, Song

song = Song('example', half=1, bars=4)
tune, beat, low = song.tune, song.beat, song.low

# instruments: first the ten filter waves and the kick, then our own
song.filter_waves()
song.wave('bass', 7, 3, 3, [(1, 0)])
song.pulse('lead', 0xC4, [(HALF, 0), (QUARTER, 0)], vibrato=(16, 1))
song.pulse('echo', 0x63, [(THIN, 0)], pan='R')
song.chord('minor', 0x93, [0, 3, 7])
song.chord('major', 0x93, [0, 4, 7])
song.drum('k', [(0xF1, 0x43, 1), (0xD1, 0x45, 1), (0, 0x56, 2)])
song.drum('s', [(0xC1, 0x31, 1), (0xB2, 0x42, 3), (0, 0x33, 4)])
song.drum('h', [(0x51, 0x10, 2)])

groove, fill = beat('k.h.s.h.k.k.s.h.'), beat('k.h.s.h.k.s.s.ss')


def ground(b, o):
    return low('K.b.o.b.K.b.o.b.', dict(b=b, o=o))


song.part(0, lead=[tune('@lead A5.4 C6.2 B5.2 E5.8'), tune('@lead F5.4 A5.2 G5.2 C5.8'), tune('@lead D5.2 E5.2 G5.4 B5.6 A5.2'), tune('@lead G#5.6 E5.10')],
          harmony=[tune('@echo *.16')] * 4,
          low=[ground('A2', 'A3'), ground('F2', 'F3'), ground('G2', 'G3'), ground('E2', 'E3')],
          beat=[groove, groove, groove, fill])
song.part(1, lead=[tune('@lead C6.6 A5.2 E5.8'), tune('@lead A5.6 F5.2 C5.8'), tune('@lead B4.2 D5.2 G5.4 A5.4 B5.4'), tune('@lead A5.12 -.4')],
          harmony=[tune('@minor -.2 A3.4 A3.2 -.2 A3.4 A3.2'), tune('@major -.2 F3.4 F3.2 -.2 F3.4 F3.2'),
                   tune('@major -.2 G3.4 G3.2 -.2 G3.4 G3.2'), tune('@minor -.2 A3.4 A3.10')],
          low=[ground('A2', 'A3'), ground('F2', 'F3'), ground('G2', 'G3'), ground('A2', 'A3')],
          beat=[groove, groove, groove, fill])
