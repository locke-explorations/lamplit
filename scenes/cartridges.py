#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
"""Packs the finished cartridge files into one small download, lamplit-cartridges.zip: python3 scenes/cartridges.py"""
import hashlib, pathlib, tempfile, zipfile
here = pathlib.Path(__file__).resolve().parent; up = here.parent; out = here / 'lamplit-cartridges.zip'
A = [('lakeside-walk.gbc', 'scenes/lakeside-walk/lakeside-walk.gbc', '4 MB', 'Left and right walk, up and down turn the hour. A stops, B speeds up time. Start pauses, Select: music.'),
     ('be-the-firefly.gbc', 'scenes/firefly/firefly.gbc', '4 MB', 'The arrows fly, B faster, A lets it fly by itself. Start pauses, Select: flicker off, on.'),
     ('turning-island.gbc', 'scenes/turning-island/turning-island.gbc', '4 MB', 'Left and right turn it, up and down whirl it around, A stops. Start pauses, Select: music.'),
     ('sunset-in-the-wind.gbc', 'scenes/sunset-wind/sunset-wind.gbc', '4 MB', 'A skips a stone, up and down turn the hour, B speeds up time. Start pauses, Select: music.'),
     ('creature-of-light.gbc', 'scenes/light-creature/light-creature.gbc', '4 MB', 'A bites it and it heals, the arrows turn it, B hatches a new one.'),
     ('sunset-by-the-lake.gbc', 'baked/sunset-water/sunset.gbc', '1 MB', 'A skips a stone, up and down turn the hour, B speeds up time. Start pauses, Select: music.'),
     ('lanterns-by-a-pond.gbc', 'baked/pond/pond.gbc', '256 KB', 'Left and right walk, A and B switch the lanterns, down skips a stone.'),
     ('lanterns.gbc', 'baked/lanterns/lanterns.gbc', '256 KB', 'Left and right walk, A and B switch the lanterns.')]
B = [('with-the-light-part/lakeside-whole-day.gbc', 'scenes/lakeside-day/lakeside.gbc', '32 KB'), ('with-the-light-part/lakeside-first.gbc', 'scenes/lakeside/lakeside.gbc', '32 KB')]
if (up / 'scenes/lakeside-night/lakeside.gbc').exists(): B.insert(0, ('with-the-light-part/lakeside-night.gbc', 'scenes/lakeside-night/lakeside.gbc', '32 KB'))
text = f"""Lamplit: glowing light for the Game Boy Color
https://github.com/locke-explorations/lamplit

ON A CARTRIDGE
Writing a file to a rewritable cartridge replaces the game on it and may erase its save.
These are made for any Game Boy Color and need nothing else:

""" + ''.join(f'  {n:26}{s:8}{keys}\n' for n, _, s, keys in A) + """
IN AN EMULATOR
Any Game Boy Color emulator that is true to the console, such as SameBoy or mGBA.

WITH THE LIGHT PART
The folder with-the-light-part holds games for the live light. They glow in the page
https://locke-explorations.github.io/lamplit/ or on a ModRetro Chromatic with the light part.
Everywhere else they show the same picture without light.

WHAT WAS TESTED
All of these were tested in emulators. Of the ordinary cartridges, only an earlier build of the
plain sunset has run on a real console so far. The project's TESTED.md says how each was checked.

SOURCE AND LICENSES
The source of every scene is in the project, in the folders scenes/ and baked/.
The scenes are under the GPL-3.0 (LICENSE.txt), the lanterns and the music under the MIT license.
Everything by others is in NOTICES.txt.
"""
raw_notices = (up / 'emulator/web/NOTICES.txt').read_text(encoding='utf-8')
if '\nuCity 1.3' not in raw_notices: raise SystemExit('emulator/web/NOTICES.txt is missing the uCity 1.3 marker')
head = raw_notices.split('\nuCity 1.3', 1)[0].rstrip()
for old, new in (('Garden at night:', 'Sunset by the lake:'), (' and Garden at night hold', ' hold')):
    if old not in head: raise SystemExit(f'emulator/web/NOTICES.txt is missing expected text: {old!r}')
    head = head.replace(old, new, 1)
notices = head + '\n\nMIT license, for the parts named above:\n\n' + (up / 'music/LICENSE').read_text(encoding='utf-8')
fd, tmp_name = tempfile.mkstemp(dir=here, prefix='.lamplit-cartridges.', suffix='.zip')
tmp = pathlib.Path(tmp_name)
try:
    with open(fd, 'wb') as fh, zipfile.ZipFile(fh, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        def put(name, data):
            i = zipfile.ZipInfo('lamplit-cartridges/' + name, (2026, 12, 25, 0, 0, 0))
            i.compress_type = zipfile.ZIP_DEFLATED; i.create_system = 3; i.external_attr = 0o100644 << 16
            z.writestr(i, data)
        put('README.txt', text); put('LICENSE.txt', (up / 'LICENSE').read_bytes()); put('NOTICES.txt', notices)
        for n, f, *_ in A + B: put(n, (up / f).read_bytes())
    tmp.chmod(0o644)
    tmp.replace(out)
except BaseException:
    tmp.unlink(missing_ok=True)
    raise
print(out.name, out.stat().st_size, 'bytes, SHA-256', hashlib.sha256(out.read_bytes()).hexdigest())
