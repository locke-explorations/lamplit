# Skyfire, music that follows the day

A small music engine for Game Boy Color homebrew, and the song that was written for it. The music knows what time of day it is in the game: it builds toward the sunset, turns quiet at night, and comes back bigger at sunrise. It uses the console's normal four voices.

| File | What it is |
|---|---|
| `songs/skyfire.py` | the song, 48 bars, 90 seconds a day |
| `songs/example.py` | eight bars to copy and change |
| `composer.py` | turns a song into data |
| `engine.s` | plays it, in assembly |
| `player.c` | a test cartridge |
| `build.py` | does all of it |

## Build

You need Python 3.8 or newer. For the test cartridge you also need [GBDK](https://github.com/gbdk-2020/gbdk-2020), made and tested with 4.5.0.

    export GBDK_HOME=/path/to/gbdk
    python3 build.py

This writes `build/skyfire/music.s`, the engine and the song in one file, and `build/skyfire/skyfire.gbc`, which plays it in any Game Boy Color emulator. Up and down turn the clock. Without GBDK you still get `music.s`.

## Put it into a game

1. Add `music.s` to your GBDK project.
2. Give it the time of day. `player.c` shows a complete small clock.

        uint8_t hour;           // 0 is the start of the day, 255 the middle, then back to 0
        int8_t hour_step = 1;   // 1 on the way to 255, -1 on the way back

3. Call `music_init()` once, and `music_tick()` once every picture.
4. Let one day last as many pictures as `build.py` says, 5,376 for Skyfire. The music picks its part from the hour at the start of each bar. If the player turns the clock, it changes with the next bar. Count exactly: if the hour also rests at 0 and 255, those pictures belong to the day too. A day that is even 20 pictures too long lets the hour slide away from the bars, and after a few days one bar is heard twice.

If your game has no day, keep the clock from `player.c` and the song simply goes around.

**What it takes.** Skyfire with the engine is 4,033 bytes, 2,597 in `_CODE` and 1,436 in `_CODE_1`. Both must be reachable when `music_tick()` runs. It takes at most 1,974 machine cycles a picture, 830 on average, out of 35,112 at double speed. Memory 0xCC00 to 0xCC7F belongs to it, so keep your own variables away from there. It switches no interrupts off, and it uses all four voices: a sound effect of yours will be overwritten by the next note.

**On a real console:** Skyfire is in the sunset cartridge that ran on one Chromatic. Nobody has compared the sound with the emulator yet. **Not tested:** the older gray Game Boy.

## Write your own song

Copy `songs/example.py`, change it, and run `python3 build.py songs/yours.py`. A song is a day with two halves. `half` says how many parts each half has, `bars` how many bars are in a part. The example has two parts of four bars. A bar has 16 steps.

**A tune** is one line for each bar. A note has a name and a length in steps, and the lengths must add up to 16.

    tune('@lead A5.4 C6.2 B5.2 E5.8')

| Write | To get |
|---|---|
| `@lead` | the instrument for the notes after it |
| `F#5.3` | F sharp for 3 steps |
| `-.2` | silence |
| `=.4` | the note before goes on |
| `~D5.2` | a new pitch without a new attack |
| `*.16` | second voice only: repeats the first voice a little later, an echo |

**Kick and bass** share the wave voice: `low('K.b.o.b.K.b.o.b.', dict(b='A2', o='A3'))`. `K` is the kick, the other letters are the notes you name, `.` holds and `-` is silent. The bass plays the instrument called `bass`.

**Drums** are 16 signs as well: `beat('k.h.s.h.k.k.s.h.')`, with the letters you gave your drums; `.` holds and `-` is silent.

**Instruments** change with every picture, which is where the sound comes from.

- `song.pulse(name, envelope, steps)`: each step is a width and semitones up. `[(HALF, 12), (HALF, 0), (QUARTER, 0)]` jumps down an octave and gets thinner. `envelope` is the console's volume register, 0xF3 is loud and fades.
- `song.chord(name, envelope, [0, 4, 7])`: one voice runs through a chord so fast that it sounds like one.
- `song.wave(name, first, last, speed, steps)`: moves through waves, like a filter opening. `song.filter_waves()` makes ten of them and a kick.
- `song.drum(letter, hits)`: each hit is a volume, a noise register and a length in pictures.

**Parts.** `song.part(number, lead, harmony, low, beat, shift=0)` takes a list of bars for each voice. `shift` moves the part up by semitones. `song.loud` has one number from 0 to 7 for each bar. If the build is as loud as the drop, the drop won't hit.

**Good to know**

- A small speaker plays very little deep bass. In Skyfire a pulse voice called `punch` doubles the kick, so that the beat survives there.
- `gate`, which lets a note go early, only works at the normal speed of `(7, 7)`, about 128 beats a minute. The speed is two numbers, pictures for an even and for an odd step: `(8, 6)` swings, `(6, 6)` is about 149 beats a minute.
- The limits: at most 256 bars in a whole day (a power of two per part), 31 instruments, 256 different bars, and 256 bytes each for all instrument steps and all drums. The composer tells you when you reach one, and when a bar doesn't add up to 16.

## Where it comes from

Engine, tune, chords and instruments were written from scratch. No existing tune, sample or music engine was used.

The engine, the tools and the songs are under the [MIT license](LICENSE), so you can use and change them in your own game, also in one you sell. A cartridge built with GBDK also holds parts of GBDK's library.
