#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
"""Packs the small download for the Chromatic, lamplit-chromatic.zip: python3 chromatic/download.py
The chip file's name and checksum come from try-the-light.sh, so there is one place to change them."""
import hashlib, pathlib, re, zipfile
here = pathlib.Path(__file__).resolve().parent; out = here / 'lamplit-chromatic.zip'
script = (here / 'try-the-light.sh').read_bytes()
name, want = (re.search(rb'^' + k + rb'=(\S+)$', script, re.M)[1].decode() for k in (b'FILE', b'SUM'))
chip = (here / name).read_bytes()
if hashlib.sha256(chip).hexdigest() != want:
    raise SystemExit(f"{name} isn't the file that try-the-light.sh names")
rows = (here / 'SHA256SUMS').read_text().splitlines()
target = re.compile(rf'\S+\s+\*?{re.escape(name)}')
if [row for row in rows if target.fullmatch(row.strip())] != [f'{want}  {name}']:
    raise SystemExit(f'SHA256SUMS must list {name} exactly once with the expected checksum')
text = f"""The Lamplit light demo for the ModRetro Chromatic

An unofficial experiment, at your own risk. It isn't made or supported by ModRetro.
It is gone when the power is. Nothing is installed on the console.
It runs its own small demo for now and doesn't play your cartridges yet. It has run on one
Chromatic so far, ours. An AI made it, and no chip engineer has checked it.

ONCE, IF YOU DON'T HAVE IT: the free loader openFPGALoader. With Homebrew (https://brew.sh),
open Terminal and type:   brew install openfpgaloader

1. SWITCH OFF, THEN REMOVE THE CARTRIDGE. With one in, its game and its save may be lost.
2. Switch the console on and plug it into your Mac with a USB cable that carries data.
   Close ModRetro's updater if it is open.
3. Open Terminal. Type  sh  and a space, drag try-the-light.sh from this folder into the
   window, and press Return. If your Mac asks whether Terminal may open the folder, say OK.
4. Type  empty  when it asks about the slot. After the load the screen stays black for about
   five seconds, then the lake appears. Touch nothing and a whole night passes in 30 seconds.
   SELECT switches the light off and on, up and down turn the hour.
5. BACK TO NORMAL: switch off, UNPLUG THE USB CABLE, wait a few seconds, switch on.
   With the cable in, the demo can stay. Put a cartridge in only after you have seen the
   console's normal start-up screen, and switch it off first.

Never load {name} with a tool that says "flash" or "install".
Those write the console's permanent memory, and this demo isn't meant for that.

What was tested and what nobody knows yet, pictures of the steps, and what to do if something
goes wrong:   https://github.com/locke-explorations/lamplit/tree/main/chromatic

{name}
SHA-256 {want}

The chip file and the script are under the GPL-3.0 (LICENSE.txt). The parts by others are in
NOTICES.txt. The complete source is in the project: https://github.com/locke-explorations/lamplit
"""
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for n, data, mode in (('START-HERE.txt', text.encode(), 0o644), ('try-the-light.sh', script, 0o755), (name, chip, 0o644),
                          ('NOTICES.txt', (here / 'NOTICES.md').read_bytes(), 0o644), ('LICENSE.txt', (here.parent / 'LICENSE').read_bytes(), 0o644)):
        i = zipfile.ZipInfo('lamplit-chromatic/' + n, (2026, 12, 24, 0, 0, 0)); i.compress_type = zipfile.ZIP_DEFLATED; i.create_system = 3; i.external_attr = (0o100000 | mode) << 16
        z.writestr(i, data)
print(out.name, out.stat().st_size, 'bytes')
