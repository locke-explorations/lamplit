#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Packs the small download for the Chromatic, lamplit-chromatic.zip: python3 chromatic/download.py
The chip file's name and checksum come from try-the-light.sh, so there is one place to change them."""
import hashlib, os, pathlib, re, sys, tempfile, zipfile

RESERVED = {'start-here.txt', 'try-the-light.sh', 'notices.txt', 'license.txt'}

def _read_required(path, label=None):
    if not path.is_file():
        raise SystemExit(f'Missing {label or path.name}')
    return path.read_bytes()

def _setting(script, key):
    matches = re.findall(rb'^' + key + rb'=(\S+)$', script, re.M)
    if len(matches) != 1:
        raise SystemExit(f'try-the-light.sh must define {key.decode("ascii")} once')
    try:
        return matches[0].decode('utf-8')
    except UnicodeDecodeError:
        raise SystemExit(f'try-the-light.sh has non-UTF-8 {key.decode("ascii")}') from None

def main():
    if len(sys.argv) != 1:
        raise SystemExit(__doc__)
    here = pathlib.Path(__file__).resolve().parent
    out = here / 'lamplit-chromatic.zip'
    script = _read_required(here / 'try-the-light.sh')
    if b'\r' in script:
        raise SystemExit('try-the-light.sh must use LF line endings')
    name = _setting(script, b'FILE')
    want = _setting(script, b'SUM')
    if (not name or name in ('.', '..') or name != name.strip()
            or any(c in name for c in ('/', '\\', ':', '\x00')) or any(ord(c) < 32 for c in name)):
        raise SystemExit(f'Invalid chip file name in try-the-light.sh: {name!r}')
    if name.casefold() in RESERVED:
        raise SystemExit(f'Chip file name collides with package file: {name!r}')
    if not re.fullmatch(r'[0-9a-f]{64}', want):
        raise SystemExit(f'Invalid SHA-256 checksum in try-the-light.sh: {want!r}')
    chip_path = here / name
    if not chip_path.is_file():
        raise SystemExit(f'Missing chip file {name}')
    if here not in chip_path.resolve().parents:
        raise SystemExit(f'{name} points outside {here.name}')
    chip = chip_path.read_bytes()
    if hashlib.sha256(chip).hexdigest() != want:
        raise SystemExit(f"{name} isn't the file that try-the-light.sh names")
    sums_path = here / 'SHA256SUMS'
    if not sums_path.is_file():
        raise SystemExit('Missing SHA256SUMS')
    rows = sums_path.read_text(encoding='utf-8').splitlines()
    target = re.compile(rf'\S+\s+\*?{re.escape(name)}')
    if [row for row in rows if target.fullmatch(row.strip())] != [f'{want}  {name}']:
        raise SystemExit(f'SHA256SUMS must list {name} exactly once with the expected checksum')
    notices = _read_required(here / 'NOTICES.md')
    license_bytes = _read_required(here.parent / 'LICENSE')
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
    entries = (
        ('START-HERE.txt', text.encode('utf-8'), 0o644),
        ('try-the-light.sh', script, 0o755),
        (name, chip, 0o644),
        ('NOTICES.txt', notices, 0o644),
        ('LICENSE.txt', license_bytes, 0o644),
    )
    tmp = None
    try:
        with tempfile.NamedTemporaryFile(dir=out.parent, prefix=f'.{out.name}.', suffix='.tmp', delete=False) as f:
            tmp = pathlib.Path(f.name)
            with zipfile.ZipFile(f, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
                for n, data, mode in entries:
                    i = zipfile.ZipInfo('lamplit-chromatic/' + n, (2026, 12, 24, 0, 0, 0))
                    i.compress_type = zipfile.ZIP_DEFLATED
                    i.create_system = 3
                    i.external_attr = (0o100000 | mode) << 16
                    z.writestr(i, data)
        os.chmod(tmp, 0o644)
        os.replace(tmp, out)
        tmp = None
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)
    print(out.name, out.stat().st_size, 'bytes')

if __name__ == '__main__':
    main()
