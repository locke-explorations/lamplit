#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Reads the instructions people get and checks that the three switch-off steps are in them: python3 wording.py [the chromatic folder]
It only reads text. It starts neither the script nor a loader. It also checks that the download holds the same script and the chip file that the script names."""
import hashlib, pathlib, re, sys, zipfile
here = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent; bad = []
def ok(name, good):
    print('ok  ' if good else 'BAD ', name)
    if not good: bad.append(name)
z = zipfile.ZipFile(here / 'lamplit-chromatic.zip'); inside = lambda n: z.read('lamplit-chromatic/' + n)
script = (here / 'try-the-light.sh').read_bytes()
flat = lambda s: re.sub(r'\s+', ' ', re.sub(r'["\\*]', ' ', s)).lower()
want = {'START-HERE.txt in the download': (flat(inside('START-HERE.txt').decode()), ['1. switch off, then remove the cartridge.', 'back to normal: switch off, unplug the usb cable, wait a few seconds, switch on.', 'put a cartridge in only after you have seen the console\'s normal start-up screen, and switch it off first.']),
        'try-the-light.sh': (flat(script.decode()), ['1. switch off, then remove the cartridge.', '1. switch the console off. 2. unplug the usb cable.', '4. to play a cartridge, switch it off again first, then put it in.']),
        'README.md, the steps': (flat((here / 'README.md').read_text(encoding='utf-8')), ['1. switch off, then remove the cartridge. with one in,', 'back to normal: switch off, unplug the cable, wait a few seconds, switch on.', 'put a cartridge in only after you have seen the console\'s normal start-up screen, and switch it off first.', '1. switch off, then remove the cartridge. switch the console on and plug it in.'])}
for n, (text, parts) in want.items():
    for p in parts: ok(f'{n}: "{p}"', text.count(p) == 1)
    ok(f'{n}: no other way to take the cartridge out', not re.search(r'(take|pull) the cartridge( out)?', text))
ok('the script in the download is try-the-light.sh', inside('try-the-light.sh') == script)
name, sha = (re.search(rb'^' + k + rb'=(\S+)$', script, re.M)[1].decode() for k in (b'FILE', b'SUM'))
ok(f'the chip file in the download is {name} with the checksum in the script', hashlib.sha256(inside(name)).hexdigest() == sha == hashlib.sha256((here / name).read_bytes()).hexdigest())
print(f'{len(bad)} bad' if bad else 'all good'); sys.exit(1 if bad else 0)
