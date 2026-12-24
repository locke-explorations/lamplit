# SPDX-License-Identifier: MIT
"""Skyfire: a trance anthem in E minor, 128 beats a minute, one day of 90 seconds.

The tune falls like the sun, a step lower in every bar, and it comes back all day: teased by day, in full at sunset,
slow at night, higher and in two voices at sunrise. Parts 0 to 5 are the way down, 6 to 11 the way back up.
"""
from composer import HALF, QUARTER, THIN, Song

song = Song('skyfire', half=6, bars=4, speed=(7, 7), echo=3, upper=1390)
tune, beat = song.tune, song.beat

# ---- instruments
song.filter_waves()
H, Q, O = HALF, QUARTER, THIN
song.wave('bass', 9, 4, 2, [(1, 0)])
song.wave('soft', 4, 1, 3, [(1, 0)])
song.wave('open', 2, 9, 6, [(1, 0)])
song.wave('glow', 0, 5, 9, [(2, 0)], vibrato=(30, 1))
song.wave('tom', song.kick_wave, song.kick_wave, 0,
          [(1, 16), (1, 11), (1, 7), (1, 4), (1, 2), (1, 0), (2, 0), (2, 0), (3, 0), (0, 0)])
song.pulse('lead', 0xD6, [(H, 12), (H, 0), (H, 0), (Q, 0), (Q, 0), (H, 0), (H, 0), (H, 0)], 5, vibrato=(20, 1), release=0x52, gate=4)
song.pulse('big', 0xE7, [(H, 12), (H, 0), (Q, 12), (H, 0)], 0, vibrato=(20, 1), release=0x52, gate=4)
song.pulse('soar', 0xF7, [(H, 0), (H, 0), (Q, 0), (Q, 0)], 0, vibrato=(18, 2), slide=2)
song.pulse('duet', 0xD6, [(Q, 12), (Q, 0), (Q, 0), (O, 0), (O, 0), (Q, 0)], 1, vibrato=(20, 1))
song.pulse('pluck', 0xC2, [(H, 12), (Q, 0), (Q, 0), (O, 0)], 3)
song.pulse('echo', 0x73, [(Q, 0), (O, 0)], 1, pan='R')
song.pulse('nightecho', 0x64, [(O, 0)], pan='L')
song.pulse('bell', 0xB3, [(O, 24), (O, 12), (H, 0), (H, 0), (Q, 0), (Q, 0)], 2, vibrato=(24, 1))
song.pulse('arpL', 0xD2, [(Q, 0), (O, 0)], pan='L')
song.pulse('arpR', 0xD2, [(Q, 0), (O, 0)], pan='R')
song.pulse('punch', 0xF1, [(H, 30), (H, 21), (H, 13), (H, 7), (H, 2), (H, 0)])  # the part of the kick a small speaker can play
song.pulse('siren', 0x4C, [(H, 0), (Q, 0), (O, 0), (Q, 0)], 0, slide=2)
song.pulse('star', 0xA1, [(O, 12), (H, 0), (O, 0)], 2)
song.chord('maj', 0xC3, [0, 4, 7, 12])
song.chord('min', 0xC3, [0, 3, 7, 12])
song.chord('majp', 0x2A, [0, 4, 7, 12])                                         # these two swell instead of fading
song.chord('minp', 0x2A, [0, 3, 7, 12])

song.drum('k', [(0xF1, 0x43, 1), (0xD1, 0x45, 1), (0, 0x56, 2)])
song.drum('s', [(0xF1, 0x31, 1), (0xE2, 0x42, 3), (0, 0x33, 2), (0, 0x24, 4)])
song.drum('h', [(0x51, 0x10, 2)])
song.drum('H', [(0x82, 0x11, 3), (0, 0x10, 2)])
song.drum('t', [(0x31, 0x00, 1)])
song.drum('c', [(0xF1, 0x31, 1), (0xF5, 0x32, 6), (0, 0x22, 12), (0, 0x21, 10)])
song.drum('w', [(0x1F, 0x63, 56), (0x87, 0x63, 40)])
song.drum('1', [(0x81, 0x53, 2), (0, 0x44, 2)])
song.drum('2', [(0xA1, 0x43, 2), (0, 0x42, 2)])
song.drum('3', [(0xB1, 0x42, 3), (0x91, 0x33, 4)])                              # 3 and 4 hit twice: a roll
song.drum('4', [(0xD1, 0x33, 3), (0xB1, 0x32, 4)])
song.drum('u', [(0x1C, 0x52, 14), (0, 0x44, 14), (0, 0x42, 14), (0, 0x34, 14), (0, 0x32, 14), (0, 0x24, 14), (0, 0x22, 14), (0, 0x12, 14)])

# ---- the tune, over E minor D C G, then C D B E minor
T1 = '@lead B5.3 A5.3 G5.2 E5.4 G5.4'
T2 = '@lead A5.3 G5.3 F#5.2 D5.6 F#5.2'
T3 = '@lead G5.3 F#5.3 E5.2 C6.6 B5.2'
T4 = '@lead B5.3 A5.3 G5.2 @soar D6.8'
T5 = '@lead E6.3 D6.3 C6.2 G5.4 C6.4'
T6 = '@lead D6.3 B5.3 A5.2 F#5.6 A5.2'
T7 = '@lead D#6.3 B5.3 F#5.2 B5.4 A5.4'
T8 = '@lead G5.3 F#5.3 E5.10'
SECOND = ['@duet C6.3 B5.3 A5.2 E5.4 G5.4', '@duet A5.3 G5.3 F#5.2 D5.6 F#5.2', '@duet B5.3 F#5.3 D#5.2 F#5.4 D#5.4',
          '@duet E5.2 F#5.2 G5.2 A5.2 G5.8']
CHORDS = dict(Em='E4 G4 B4 E5 G4 B4 E5 G5', C='E4 G4 C5 E5 G4 C5 E5 G5', G='D4 G4 B4 D5 G4 B4 D5 G5',
              D='D4 F#4 A4 D5 F#4 A4 D5 F#5', B='D#4 F#4 B4 D#5 F#4 B4 D#5 F#5', Bm='D4 F#4 B4 D5 F#4 B4 D5 F#5')
BASS = dict(Am='A1 A2 E2', C='C2 C3 G2', D='D2 D3 A2', Em='E2 E3 B2', G='G2 G3 D3', B='B1 B2 F#2', Bm='B1 B2 F#2')


def louder(bar):
    return tune(bar.replace('@lead', '@big'))


def arp(chord, left='arpL', right='arpR'):
    notes = CHORDS[chord].split()
    voice = {0: f'@{left} ', 2: f'@{right} ' if right != left else ''}
    return tune(' '.join(voice.get(i % 4, '') + f'{notes[i % 8]}.1' for i in range(16)))


def hit(kind, root):
    """the punch of the kick on the beat, a chord off the beat"""
    return tune(' '.join([f'@punch E3.2 @{kind} {root}.2'] * 4))


def hit_arp(chord):
    n = CHORDS[chord].split()
    return tune(' '.join(f'@punch E3.1 @arpL {n[k]}.1 @arpR {n[k + 1]}.1 @arpL {n[k + 2]}.1' for k in (1, 3, 5, 2)))


def low(text, chord):
    return song.low(text, dict(zip('bof', BASS[chord].split())))


def rolling(chord):
    return low('K.boK.boK.boK.bo', chord)


def rolling2(chord):
    return low('K.boK.obK.boK.fo', chord)


def groove(chord):
    return low('K.b.b.o.K.b.o.b.', chord)


def toms(chord):
    b, o, _ = BASS[chord].split()
    return tune(f'@kick C2.2 @bass {b}.1 {o}.1 ' * 2 + '@tom G3.2 G3.1 E3.1 C3.2 A2.2', wave=True)


def pump(kind, root):
    return tune(f'@{kind} ' + ' '.join([f'-.1 {root}.3'] * 4))


def run(notes, voice, steps=2):
    notes = notes.split()
    return tune(f'@{voice} ' + ' '.join(f'{notes[k % len(notes)]}.{steps}' for k in range(16 // steps)), wave=True)


def deep(note, second=None):
    return tune(f'@glow {note}.10 {second}.6' if second else f'@glow {note}.16', wave=True)


def bells(*bars):
    return [tune('@bell ' + bar) for bar in bars]


def build(first, second, third, climb, chords, basses, last, roll):
    """the head of the tune, shorter and shorter, higher and higher. The bass leaves before the drop, then all is silent"""
    def head(notes):
        return tune('@lead ' + ' '.join(f'{n}.{d}' for n, d in zip(notes.split() * 2, (3, 3, 2) * 2)))
    x, y, z = third.split()
    lead = [head(first), head(second), tune(f'@lead {x}.2 {y}.2 {z}.2 {x}.2 {y}.2 {z}.2 {x}.1 {y}.1 {x}.1 {y}.1'),
            tune('@big ' + ' '.join(f'{n}.1' for n in climb.split()) + ' -.4')]
    (kind, root), bottom, top = chords[2], *last
    harmony = [pump(*chords[0]), pump(*chords[1]), tune(f'@{kind} ' + f'{root}.2 ' * 8), tune(f'@siren {bottom}.1 {top}.11 -.4')]
    ground = [low('K.b.b.b.K.b.b.b.', basses[0]), low('K.b.b.b.K.b.b.b.', basses[1]), run(BASS[basses[2]].split()[0], 'open', 1),
              tune(f'@open {bottom}.12 -.4', wave=True)]
    return lead, harmony, ground, [roll1, roll2, roll3, roll]


echo = [tune('@echo *.16')] * 4
night_echo = tune('@nightecho *.16')
light, light_crash, light_fill = beat('k.h.h.hhk.h.h.ht'), beat('c...h.hhk.h.h.ht'), beat('k.h.h.hhk.h.2.22')
drop, drop_crash, drop_fill = beat('k.H.s.Hhk.H.s.Hh'), beat('c.H.s.Hhk.H.s.Hh'), beat('k.H.s.Hhk.s.s4s4')
fast, fast_crash, fast_fill = beat('khHhshHhkhHkshHh'), beat('c.HhshHhkhHkshHh'), beat('khHhshHhs.s4s444')
slow, slow_wind, hush, wind = beat('k.....h.s.....h.'), beat('w.....h.s.....h.'), beat('t...t...t...t.t.'), beat('w...............')
roll1, roll2, roll3 = beat('k...1...k...1.1.'), beat('k.1.1.1.k.1.1.11'), beat('2.2.2.2.22222222')
roll4, roll5 = beat('333333334444----'), beat('333333334444--s4')

# ---- the way down: day, build, sunset drop (two parts), dusk, night
song.part(0, [tune('@pluck B5.3 A5.3 G5.2 E5.8'), tune('@pluck C6.3 B5.3 G5.2 E5.8'), tune('@pluck B5.3 A5.3 G5.2 D5.4 G5.4'), tune('@pluck A5.3 G5.3 F#5.2 D5.4 F#5.4')],
          [arp(c) for c in ('Em', 'C', 'G', 'D')], [groove(c) for c in ('Em', 'C', 'G', 'D')], [light_crash, light, light, light_fill])
song.part(1, *build('B5 A5 G5', 'C6 B5 A5', 'E6 D6 C6', 'D#6 B5 D#6 F#6 D#6 F#6 B6 F#6 D#6 F#6 B6 D#7',
                    (('majp', 'G3'), ('minp', 'A3'), ('majp', 'C4')), ('G', 'Am', 'C'), ('B3', 'B5'), roll4))
song.part(2, [tune(T1), tune(T2), tune(T3), tune(T4)], [hit('min', 'E4'), hit('maj', 'D4'), hit('maj', 'C4'), hit('maj', 'G3')],
          [rolling('Em'), rolling('D'), rolling('C'), toms('G')], [drop_crash, drop, drop, drop_fill])
song.part(3, [tune(T5), tune(T6), tune(T7), tune(T8)], [hit_arp('C'), hit_arp('D'), hit_arp('B'), arp('Em')],
          [rolling('C'), rolling('D'), rolling('B'), tune('@kick C2.2 @bass E2.1 E3.1 @bass E2.2 E3.2 @glow E2.8', wave=True)],
          [drop_crash, drop, drop_fill, beat('c.......w.......')])
song.part(4, bells('E5.2 G5.2 B5.2 E6.6 B5.4', 'D5.2 F#5.2 A5.2 D6.6 A5.4', 'C5.2 E5.2 G5.2 C6.6 B5.4', 'B4.2 E5.2 F#5.2 B5.10'),
          [night_echo] * 3 + [tune('@nightecho *.6 @star E7.1 B6.1 G6.1 E6.1 B5.1 G5.1 @nightecho *.4')],
          [deep('C2'), deep('B1'), deep('A1'), deep('E2')], [slow, slow, slow, wind])
song.part(5, bells('B5.6 A5.6 G5.4', 'E5.8 G5.8', 'A5.6 G5.6 F#5.4', 'D5.8 F#5.8'),
          [night_echo] * 2 + [tune('@nightecho *.6 @star D7.1 A6.1 F#6.1 D6.1 A5.1 F#5.1 @nightecho *.4'), night_echo],
          [deep('E2'), deep('C2', 'G2'), deep('D2'), deep('D2', 'A2')], [hush, hush, hush, wind])

# ---- the way up: first light, morning, build, sunrise drop (two parts), and home
song.part(6, bells('G5.6 F#5.6 E5.4', 'C6.12 B5.4', 'B5.6 A5.6 G5.4', 'D6.16'),
          [night_echo, tune('@nightecho *.11 @star E7.1 B6.1 G6.1 E6.1 B5.1'), night_echo, night_echo],
          [run('C2 C2 C2 C2 C2 C2 C2 C2', 'soft'), run('C2 C2 C3 C2 C2 C3 C2 C3', 'soft'),
           run('G2 G2 G2 G2 G2 G2 G2 G2', 'soft'), run('G2 G2 G3 G2 G2 G3 G2 G3', 'soft')], [slow_wind, slow, slow, slow])
song.part(7, [arp(c, 'pluck', 'pluck') for c in ('C', 'D', 'Em', 'Bm')], [tune('@echo *.11 @star E7.1 C7.1 G6.1 E6.1 C6.1')] + echo[:3],
          [run('{0} {0} {1} {0} {0} {1} {0} {1}'.format(*BASS[c].split()), 'bass') for c in ('C', 'D', 'Em', 'Bm')], [light, light, light, light_fill])
song.part(8, *build('C6 B5 A5', 'E6 D6 C6', 'F#6 E6 D6', 'F6 C#6 F6 G#6 F6 G#6 C#7 G#6 F6 G#6 C#7 F7',
                    (('minp', 'A3'), ('majp', 'C4'), ('majp', 'D4')), ('Am', 'C', 'D'), ('C#4', 'C#6'), roll5))
song.part(9, [louder(T1), louder(T2), louder(T3), louder(T4)], [hit('min', 'E4'), hit('maj', 'D4'), hit('maj', 'C4'), hit('maj', 'G3')],
          [rolling2('Em'), rolling2('D'), rolling2('C'), toms('G')], [fast_crash, fast, fast, fast_fill], shift=2)
song.part(10, [louder(T5), louder(T6), louder(T7), tune('@big G5.2 A5.2 B5.2 D6.2 @soar E6.8')], [tune(bar) for bar in SECOND],
          [rolling2('C'), rolling2('D'), rolling2('B'), rolling2('Em')], [fast_crash, fast, fast, fast_fill], shift=4)
song.part(11, [tune(T7), tune(T3), tune(T2), tune('@soar B5.8 @lead A5.4 F#5.4')], [hit_arp('B'), hit_arp('C'), hit_arp('D'), hit_arp('B')],
          [rolling('B'), rolling('C'), rolling('D'), rolling('B')], [drop_crash, drop, drop, drop_fill])

# the builds are quieter, so that the drops hit
song.loud = [6, 6, 6, 6, 3, 4, 4, 5, 7, 7, 7, 7, 7, 7, 7, 7, 6, 6, 6, 6, 5, 5, 5, 5,
             6, 6, 6, 6, 6, 6, 6, 6, 3, 4, 4, 5, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 6, 6]
