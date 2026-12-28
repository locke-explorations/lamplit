#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Reads the instructions people get and checks that the three switch-off steps are in them: python3 wording.py [the chromatic folder]
It only reads text. It starts neither the script nor a loader. It also checks that the download holds the same script, notices, license and chip file that the script names."""
import hashlib, pathlib, re, sys, zipfile
here = (pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent).resolve(); bad = []
def ok(name, good):
    print('ok  ' if good else 'BAD ', name)
    if not good: bad.append(name)
def field(script, key):
    m = re.search(rb'^' + key + rb'=(\S+)$', script, re.M)
    if m is None:
        raise SystemExit(f"try-the-light.sh is missing a {key.decode('utf-8')}=... line")
    return m[1].decode('utf-8')
script = (here / 'try-the-light.sh').read_bytes()
flat = lambda s: re.sub(r'\s+', ' ', re.sub(r'["\\*]', ' ', s)).lower()
with zipfile.ZipFile(here / 'lamplit-chromatic.zip') as zf:
    inside = lambda n: zf.read('lamplit-chromatic/' + n)
    want = {'START-HERE.txt in the download': (flat(inside('START-HERE.txt').decode('utf-8')), ['1. switch off, then remove the cartridge.', 'back to normal: switch off, unplug the usb cable, wait a few seconds, switch on.', 'put a cartridge in only after you have seen the console\'s normal start-up screen, and switch it off first.']),
            'try-the-light.sh': (flat(script.decode('utf-8')), ['1. switch off, then remove the cartridge.', '1. switch the console off. 2. unplug the usb cable.', '4. to play a cartridge, switch it off again first, then put it in.']),
            'README.md, the steps': (flat((here / 'README.md').read_text(encoding='utf-8')), ['1. switch off, then remove the cartridge. with one in,', 'back to normal: switch off, unplug the cable, wait a few seconds, switch on.', 'put a cartridge in only after you have seen the console\'s normal start-up screen, and switch it off first.', '1. switch off, then remove the cartridge. switch the console on and plug it in.'])}
    for n, (text, parts) in want.items():
        for p in parts: ok(f'{n}: "{p}"', text.count(p) == 1)
        ok(f'{n}: no other way to take the cartridge out', not re.search(r'(take|pull) the cartridge( out)?', text))
    ok('the script in the download is try-the-light.sh', inside('try-the-light.sh') == script)
    ok('NOTICES.txt in the download matches NOTICES.md', inside('NOTICES.txt') == (here / 'NOTICES.md').read_bytes())
    ok('LICENSE.txt in the download matches LICENSE', inside('LICENSE.txt') == (here.parent / 'LICENSE').read_bytes())
    name, sha = (field(script, k) for k in (b'FILE', b'SUM'))
    ok(f'the chip file in the download is {name} with the checksum in the script', hashlib.sha256(inside(name)).hexdigest() == sha == hashlib.sha256((here / name).read_bytes()).hexdigest())
print(f'{len(bad)} bad' if bad else 'all good'); sys.exit(1 if bad else 0)
