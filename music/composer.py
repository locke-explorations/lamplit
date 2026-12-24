# SPDX-License-Identifier: MIT
"""Turns a song written in Python into data for engine.s. Needs nothing but Python 3.8 or newer.

A day has two halves, `half` parts in each, `bars` bars in a part, 16 steps in a bar. README.md shows how to write a song.
"""
import math
import re

SEMITONE = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)
PAN = {'LR': 0xFF, 'L': 0xF0, 'R': 0x0F}
THIN, QUARTER, HALF = 0, 1, 2           # how wide a pulse is: 1/8, 1/4, 1/2
NOTES = 88                              # C2 to D#9 on a pulse voice, an octave lower on the wave voice
REFRESH = 59.7275                       # pictures a second


def midi(note):
    m = re.fullmatch(r'([A-G])([#b]?)(-?\d)', note)
    if not m:
        raise ValueError(f'not a note: {note!r}')
    return 12 * (int(m[3]) + 1) + SEMITONE[m[1]] + {'#': 1, 'b': -1, '': 0}[m[2]]


def note_number(note, wave=False):
    n = midi(note) - 35 + (12 if wave else 0)
    if not 1 <= n <= NOTES:
        raise ValueError(f'{note} is out of range for this voice')
    return n


def pitch(n):
    return max(0, min(2047, round(2048 - 131072 / (440 * 2 ** ((n + 35 - 69) / 12)))))


# ---- waves: 32 steps of 0 to 15
ANGLES = [(i + .5) / 32 * 2 * math.pi for i in range(32)]


def saw(overtones, resonance=0.):
    """a saw with its first overtones, the last ones louder with resonance: a filter, frozen"""
    wave = [0.] * 32
    for k in range(1, min(15, math.ceil(overtones)) + 1):
        gain = min(1, overtones - k + 1) * (1 + resonance * math.exp(-(k - overtones) ** 2 / 2)) / k
        wave = [w + gain * math.sin(k * x) for w, x in zip(wave, ANGLES)]
    return wave


def to_steps(wave):
    mean = sum(wave) / 32
    wave = [w - mean for w in wave]
    top = max(abs(w) for w in wave)
    return [max(0, min(15, round(7.5 + 7.5 * w / top))) for w in wave]


class Song:
    def __init__(self, name, half, bars=4, speed=(7, 7), echo=3, upper=0):
        """half: parts in half a day. bars: bars in a part, a power of two. speed: pictures an even and an odd step last.
        echo: how many steps later the echo repeats the first voice. upper: bytes that go to 0x4000 and up, with the waves"""
        if bars & (bars - 1) or half * 2 * bars > 256:
            raise ValueError('bars must be a power of two, and a day has at most 256 bars')
        self.name, self.half, self.bars, self.speed, self.echo, self.upper = name, half, bars, speed, echo, upper
        self.instruments, self.drums = {}, {}
        self.macros, self.waves, self.drum_data, self.patterns = [], [], [], []
        self.parts, self.shift = [None] * (2 * half), [0] * (2 * half)
        self.loud = [7] * (2 * half * bars)

    # ---- instruments
    def macro(self, steps, loop=None):
        """steps: (width or volume, semitones up), one a picture. loop: the step it goes back to, by default the last one"""
        if loop is None:
            loop = len(steps) - 1
        data = [(width << 6) | (semitones & 0x3F) for width, semitones in steps]
        if any(not -31 <= semitones <= 31 for _, semitones in steps):
            raise ValueError('a macro reaches 31 semitones up or down')
        for i in range(len(self.macros)):
            if self.macros[i:i + len(data)] == data and self.macros[i + len(data):i + len(data) + 2] == [0x20, i + loop]:
                return i
        start = len(self.macros)
        self.macros += data + [0x20, start + loop]
        if len(self.macros) > 256:
            raise ValueError('all macros together have 256 bytes')
        return start

    def _instrument(self, name, first, steps, loop, vibrato, slide, pan, sixth, seventh, gate):
        if gate and tuple(self.speed) != (7, 7):
            raise ValueError('gate only works at a speed of (7, 7)')
        if len(self.instruments) >= 31 and name not in self.instruments:
            raise ValueError('a song has at most 31 instruments')
        self.instruments[name] = [first, self.macro(steps, loop), vibrato[0], vibrato[1] << 4 | slide, PAN[pan], sixth, seventh, gate]

    def pulse(self, name, envelope, steps, loop=None, vibrato=(0, 0), slide=0, pan='LR', release=0x08, gate=0):
        """envelope: the console's volume register, 0xF3 is loud and fades. steps: (width, semitones up).
        vibrato: (pictures before it starts, depth 1 to 3). slide: 1 to 15 glides from the note before.
        gate: this many pictures before the note ends the volume register becomes `release`"""
        self._instrument(name, envelope, steps, loop, vibrato, slide, pan, 0, release, gate)

    def wave(self, name, first, last, speed, steps, loop=None, vibrato=(0, 0), slide=0, pan='LR', gate=0):
        """plays the waves first to last, `speed` pictures each. steps: (volume 1 full, 2 half, 3 quarter, 0 silent, semitones up)"""
        self._instrument(name, first, steps, loop, vibrato, slide, pan, last, speed, gate)

    def drum(self, sign, hits, pan='LR'):
        """sign: the letter that plays it. hits: (volume register or 0 to go on, noise register, pictures)"""
        self.drums[sign] = (1 + len(self.drums), len(self.drum_data))
        self.drum_data += [PAN[pan]] + [v for hit in hits for v in hit] + [0xFF]
        if len(self.drum_data) > 256:
            raise ValueError('all drums together have 256 bytes')

    def filter_waves(self, overtones=(1, 1.6, 2.3, 3.2, 4.3, 5.7, 7.4, 9.5, 12, 15), resonance=.9):
        """waves 0 to 9, a filter opening, then wave 10 and an instrument called kick"""
        for k in overtones:
            self.waves.append(to_steps(saw(k, resonance)))
        self.kick_wave = len(self.waves)
        self.waves.append(to_steps([math.sin(x) + .25 * math.sin(3 * x) for x in ANGLES]))
        fall = [(1, 31), (1, 22), (1, 14), (1, 8), (1, 3), (1, 0), (1, 0), (2, 0), (2, 0), (3, 0), (0, 0)]
        self.wave('kick', self.kick_wave, self.kick_wave, 0, fall)

    def chord(self, name, envelope, semitones, widths=(HALF, QUARTER), pan='LR', **more):
        """one voice runs through the notes of a chord, one a picture"""
        self.pulse(name, envelope, [(w, s) for w in widths for s in semitones], 0, pan=pan, **more)

    # ---- one bar of one voice
    def _pattern(self, data):
        data = tuple(data)
        if data not in self.patterns:
            if len(self.patterns) == 256:
                raise ValueError('a song has at most 256 different bars')
            self.patterns.append(data)
        return self.patterns.index(data)

    def tune(self, text, wave=False):
        """'@lead C5.3 -.1 =.4 ~D5.2 *.6': C5 for 3 steps, a rest, hold, D5 without a new attack, echo of the first voice"""
        out, length, total = [], None, 0
        for word in text.split():
            if word[0] == '@':
                out.append(0x90 + list(self.instruments).index(word[1:]))
                continue
            if word[0] == '~':
                out.append(0xC0)
                word = word[1:]
            note, _, steps = word.partition('.')
            steps = int(steps or 1)
            total += steps
            if steps != length:
                out.append(0x7F + steps)
                length = steps
            out.append({'-': 0, '=': 0x7F, '*': 0x7E}[note] if note in '-=*' else note_number(note, wave))
        if total != 16:
            raise ValueError(f'{total} steps instead of 16: {text}')
        return self._pattern(out)

    def beat(self, text):
        """16 signs: letters are drums, . holds, - is silent"""
        text = text.replace(' ', '')
        if len(text) != 16:
            raise ValueError(f'{len(text)} signs instead of 16: {text}')
        out, length = [], None
        for sign, steps in self._runs(text):
            if steps != length:
                out.append(0x7F + steps)
                length = steps
            out.append({'.': 0x7F, '-': 0}[sign] if sign in '.-' else self.drums[sign][0])
        return self._pattern(out)

    def low(self, text, notes, kick='kick', kick_note='C2'):
        """kick and bass on the wave voice in 16 signs: K is the kick, other letters come from notes, . holds, - is silent"""
        text = text.replace(' ', '')
        if len(text) != 16:
            raise ValueError(f'{len(text)} signs instead of 16: {text}')
        words, now = [], None
        for sign, steps in self._runs(text):
            if sign == 'K':
                voice, note = kick, kick_note
            elif sign in '-.':
                voice, note = now, {'-': '-', '.': '='}[sign]
            else:
                voice, note = 'bass', notes[sign]
            if voice != now and voice:
                words.append('@' + voice)
                now = voice
            words.append(f'{note}.{steps}')
        return self.tune(' '.join(words), True)

    @staticmethod
    def _runs(text):
        i = 0
        while i < len(text):
            j = i + 1
            while j < len(text) and text[j] == '.':
                j += 1
            yield text[i], j - i
            i = j

    def part(self, number, lead, harmony, low, beat, shift=0):
        """one part of the day: a list of bars for each of the four voices. shift: semitones up, for everything but the drums"""
        for voice in (lead, harmony, low, beat):
            if len(voice) != self.bars:
                raise ValueError(f'part {number}: {len(voice)} bars instead of {self.bars}')
        self.shift[number] = shift
        self.parts[number] = [p for bar in zip(lead, harmony, low, beat) for p in bar]

    # ---- the file for the assembler
    @property
    def day(self):
        """pictures in a whole day"""
        return 8 * sum(self.speed) * self.bars * 2 * self.half

    def source(self, engine):
        if None in self.parts:
            raise ValueError(f'part {self.parts.index(None)} is missing')
        if len(self.loud) != 2 * self.half * self.bars:
            raise ValueError('loud needs one number from 0 to 7 for each bar of the day')

        def array(name, values, kind='.db'):
            return [f'{name}::'] + [f'\t{kind}\t' + ', '.join(str(v) for v in values[i:i + 16]) for i in range(0, len(values), 16)]

        # parts change at the first bar that starts after these hours, an eighth of a part early so that rounding can't miss it
        hours = [min(254, round((k + 1) * 255 / self.half - 255 / self.half / 8)) for k in range(self.half)] + [255]
        vibrato = [round(depth * math.sin(2 * math.pi * (10 - k) / 10)) & 255 for depth in (1.2, 2.2, 3.6) for k in range(10)]
        lower = array('_m_freq', [pitch(n) for n in range(1, NOTES + 1)], '.dw')
        lower += array('_m_hours', hours) + array('_m_shift', [s & 255 for s in self.shift]) + array('_m_loud', [v * 17 for v in self.loud])
        lower += array('_m_order', [p for part in self.parts for p in part]) + array('_m_macros', self.macros)
        lower += array('_m_inst', [v for i in self.instruments.values() for v in i])
        lower += array('_m_drum_at', [0] + [at for _, at in self.drums.values()]) + array('_m_drums', self.drum_data) + array('_m_vibrato', vibrato)
        upper = array('_m_waves', [a << 4 | b for w in self.waves for a, b in zip(w[::2], w[1::2])])
        used, late = 16 * len(self.waves), []
        for k, p in enumerate(self.patterns):
            if used + len(p) <= self.upper:
                upper += array(f'p{k}', p)
                used += len(p)
            else:
                late += array(f'p{k}', p)
        lower += ['_m_patterns::'] + [f'\t.dw\tp{k}' for k in range(len(self.patterns))] + late
        settings = dict(SPEED_EVEN=self.speed[0], SPEED_ODD=self.speed[1], HALF=self.half, BARS=self.bars,
                        BARLOG=self.bars.bit_length() - 1, ECHO_ROWS=self.echo)
        head = ''.join(f'{k} = {v}\n' for k, v in settings.items())
        return (engine.replace('PAGE\t= 0xCC', head + 'PAGE\t= 0xCC', 1) + '\n\t.area _CODE\n' + '\n'.join(lower)
                + '\n\t.area _CODE_1\n' + '\n'.join(upper) + '\n')
