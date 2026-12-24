# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
"""Puts the emulator and the small scenes into one page: python3 make_page.py ucity.gbc play.html
The larger scenes go into the folder play/ beside it, one file each, and the page gets one when somebody picks it.
They are scripts and not data files because a page opened from a disk may load scripts only.
It deletes nothing. It stops before it writes anything when a file in play/ that it has to write isn't one of its own, or when another .js file is in there."""
import base64, gzip, json, pathlib, re, sys
here = pathlib.Path(__file__).resolve().parent
text = lambda p: base64.b64encode(pathlib.Path(p).read_bytes()).decode()
pack = lambda p: base64.b64encode(gzip.compress(pathlib.Path(p).read_bytes(), 9, mtime=0)).decode()
up = here / '../..'
GAMES = [ # baked: an ordinary cartridge that needs no light part
    {'id': 'lakeside-walk', 'name': 'The lakeside walk', 'baked': True, 'rom': pack(up / 'scenes/lakeside-walk/lakeside-walk.gbc'),
     'say': 'Left and right walk, up and down turn the hour, A stops, B speeds up time, Start pauses, Select switches the music off. Leave it alone and a day and a night pass in 90 seconds. Press Sound for the music.',
     'about': 'The lakeside walk is our own 4 MB cartridge, for an ordinary Game Boy Color.'},
    {'id': 'firefly', 'name': 'Be the firefly', 'baked': True, 'mix': True, 'rom': pack(up / 'scenes/firefly/firefly.gbc'),
     'say': 'You are the only light. The arrows fly, B is faster, A lets it fly by itself, Start pauses. Wake your eight sleeping friends. Press Sound for the harp.',
     'about': 'Be the firefly is our own 4 MB cartridge, for an ordinary Game Boy Color. Two pictures take turns, and this page mixes them the way frame blending does.'},
    {'id': 'turning-island', 'name': 'The turning island', 'baked': True, 'rom': pack(up / 'scenes/turning-island/turning-island.gbc'),
     'say': 'It turns by itself, and one year passes in one day. Left and right turn it, up and down whirl it around, A stops, Start pauses, Select switches the music off. Press Sound for the music.',
     'about': 'The turning island is our own 4 MB cartridge, for an ordinary Game Boy Color.'},
    {'id': 'pond', 'name': 'Lanterns by a pond', 'baked': True, 'rom': pack(up / 'baked/pond/pond.gbc'),
     'say': 'Left and right walk, A lights or puts out the nearest lamp, B all of them. Down skips a stone across the water.',
     'about': 'Lanterns by a pond is an example of the <a href="maker.html">maker</a>, 256 KB, for an ordinary Game Boy Color.'},
    {'id': 'sunset-wind', 'name': 'Sunset in the wind', 'baked': True, 'rom': pack(up / 'scenes/sunset-wind/sunset-wind.gbc'),
     'say': 'A day and a night in 90 seconds. A skips a stone across the water, up and down move the hour, B speeds up time, Start pauses, Select switches the music off. Press Sound for the music.',
     'about': 'Sunset in the wind is our own 4 MB cartridge, for an ordinary Game Boy Color. The leaves move like an apple branch in a film by Coyau, Wikimedia Commons, <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>.'},
    {'id': 'light-creature', 'name': 'The creature of light', 'baked': True, 'rom': pack(up / 'scenes/light-creature/light-creature.gbc'),
     'say': 'It isn’t an animation, the Game Boy works it out live. A bites a piece out of it, and it heals. The arrows turn it around, B hatches a new one. When it dives, wait a moment.',
     'about': 'The creature of light is our own 4 MB cartridge, for an ordinary Game Boy Color. It lives by a coarse version of <a href="https://arxiv.org/abs/1812.05433">Lenia</a>.'},
    {'id': 'lanterns', 'name': 'Lanterns', 'baked': True, 'rom': pack(up / 'baked/lanterns/lanterns.gbc'),
     'say': 'Left and right walk, A lights or puts out the nearest lamp, B all of them.',
     'about': 'Lanterns is the example scene of the <a href="maker.html">maker</a>, 256 KB, for an ordinary Game Boy Color.'},
    {'id': 'lakeside-night', 'name': 'Lakeside, sunrise and meteor', 'rom': pack(up / 'scenes/lakeside-night/lakeside.gbc'), 'skip': 306,
     'say': 'Leave it alone: fireflies under the moon, a pink sunrise, and a meteor that breaks apart over the lake, 30 seconds with music. Left and right walk, up and down turn the hour, A stops the walk, Select turns the light off and on.',
     'about': 'This Lakeside is our own 32 KB cartridge. On an ordinary Game Boy Color it shows the picture without the light.'},
    {'id': 'lakeside-day', 'name': 'Lakeside, the whole day', 'rom': pack(up / 'scenes/lakeside-day/lakeside.gbc'),
     'say': 'Leave it alone and a day and a night pass in 90 seconds, with music. Left and right walk, up and down turn the hour, A stops, Select turns the light off and on.',
     'about': 'Lakeside is our own 32 KB cartridge. On an ordinary Game Boy Color it shows the picture without the light.'},
    {'id': 'lakeside', 'name': 'Lakeside, the first', 'rom': pack(up / 'scenes/lakeside/lakeside.gbc'),
     'say': 'Left and right walk, up and down move the hour. Leave it alone and the evening passes by itself. A stops, Select turns the light off and on.',
     'about': 'The first Lakeside is the game that ran inside a real Chromatic with the light part. On an ordinary Game Boy Color it shows the picture without the light.'},
    {'id': 'garden', 'name': 'Garden at night', 'rom': pack(up / 'scenes/test-garden/glow.gbc'),
     'say': 'The walk runs by itself until you press a key. A leaves a glowing orb, B clears them, Select turns the light off and on.',
     'about': 'Garden at night is our own test cartridge, 32 KB. On an ordinary Game Boy Color it shows its painted night instead.'},
    {'id': 'ucity', 'name': 'µCity at night', 'rom': pack(sys.argv[1]), 'table': text(here / 'ucity-night.table'), 'state': text(here / 'city.state'),
     'say': 'Arrow keys look around the city, A builds, Start opens the menu. The game itself isn’t changed: its light comes from a separate 68-byte table.',
     'about': '<a href="https://codeberg.org/SkyLyrac/ucity">µCity</a> 1.3 by Antonio Niño Díaz (SkyLyrac), not changed. '
              'Code: <a href="https://www.gnu.org/licenses/gpl-3.0.html">GPL-3.0 or later</a>. '
              'Graphics and music: <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.'},
]
core = (here / '../core/lightcore.js').read_text(encoding='utf-8')
assert '</script' not in core
page = (here / 'template.html').read_text(encoding='utf-8').replace('/*LIGHTCORE*/', core)
SMALL = 32768 # up to this size a scene is inside the page
parts = pathlib.Path(sys.argv[2]).resolve().parent / 'play'; files = {}
for g in GAMES:
    if len(g['rom']) <= SMALL: continue
    data = json.dumps({k: g.pop(k) for k in ('rom', 'table', 'state') if k in g}); g['mb'] = f'{len(data) / 1e6:.1f}'
    words = 'µCity 1.3 by Antonio Niño Díaz, not changed. Code GPL-3.0-or-later, graphics and music CC BY-SA 4.0' if g['id'] == 'ucity' else f"{g['name']}, from the Lamplit project, GPL-3.0-only"
    files[f"{g['id']}.js"] = f"/* {words}. Source and credits: https://github.com/locke-explorations/lamplit */\nscene('{g['id']}', {data})\n"
page = page.replace('/*GAMES*/', 'const GAMES = ' + json.dumps(GAMES, ensure_ascii=False).replace('</', '<\\/'))
notices = (here / 'NOTICES.txt').read_text(encoding='utf-8'); assert '--' not in notices
page = page.replace('<script>', '<!--\n' + notices + '-->\n<script>', 1)
def ours(p): # a file that this script made for this scene, and not a link to somewhere else
    with open(p, encoding='utf-8', errors='replace') as f: head = f.read(600)
    return p.is_file() and not p.is_symlink() and re.match(r"/\* [^\n]*Source and credits: https://github\.com/locke-explorations/lamplit \*/\nscene\('" + re.escape(p.stem) + "', ", head)
there = sorted(parts.glob('*.js')) if parts.exists() else []
wrong = [f'{p.name}: not in this list of scenes' for p in there if p.name not in files] + [f"{p.name}: this script didn't make it" for p in there if p.name in files and not ours(p)]
if parts.is_symlink(): wrong.append('play is a link to another folder')
if wrong: sys.exit(f'Nothing was written. Move these out of {parts} first:\n  ' + '\n  '.join(wrong))
parts.mkdir(exist_ok=True)
for name, script in files.items(): (parts / name).write_text(script, encoding='utf-8', newline='\n')
pathlib.Path(sys.argv[2]).write_text(page, encoding='utf-8', newline='\n')
