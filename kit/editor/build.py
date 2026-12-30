#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
"""Puts editor.html together: the page, the emulator core (lightcore.js), the garden example and the kit code, in one file.

python3 editor/build.py path/to/lightcore.js"""
import base64, json, os, pathlib, re, sys, tempfile
here = pathlib.Path(__file__).resolve().parent

# what the editor puts in its .zip
KIT_FILES = ['LICENSE', *(f'gbdk/{n}' for n in ('light.c', 'light.h', 'effects.c', 'effects.h', 'evening.c', 'evening.h', 'evening_sky.c')),
             *(f'rgbds/{n}' for n in ('light.asm', 'light.inc', 'effects.asm', 'effects.inc', 'evening.asm'))]

def _write_text_atomic(path, content):
    tmp = None
    try:
        with tempfile.NamedTemporaryFile('w', dir=path.parent, prefix=f'.{path.name}.', suffix='.tmp',
                                         encoding='utf-8', newline='\n', delete=False) as f:
            tmp = pathlib.Path(f.name)
            f.write(content)
        os.chmod(tmp, 0o644)
        os.replace(tmp, path)
        tmp = None
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)

def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    core_path = pathlib.Path(sys.argv[1])
    if not core_path.is_file():
        sys.exit(f'Missing core file {core_path}')
    core = core_path.read_text(encoding='utf-8')
    if "</script" in core.lower():
        sys.exit("lightcore.js must not contain </script")
    rom_path = here.parent / "example/rgbds/garden.gbc"
    if not rom_path.is_file():
        sys.exit(f'Missing example ROM {rom_path}')
    rom_bytes = rom_path.read_bytes()
    if not rom_bytes:
        sys.exit(f'Example ROM {rom_path} is empty')
    rom = base64.b64encode(rom_bytes).decode('ascii')
    kit = {}
    for name in KIT_FILES:
        path = here.parent / name
        if not path.is_file():
            sys.exit(f'Missing kit file {path}')
        kit[name] = path.read_text(encoding='utf-8')
    # JSON inside a script element: no "<", so that nothing in a file can end the element
    kit_json = json.dumps(kit, ensure_ascii=False).replace('<', '\\u003c')
    src_path = here / "editor.src.html"
    if not src_path.is_file():
        sys.exit(f'Missing template {src_path}')
    template = src_path.read_text(encoding='utf-8')
    tokens = {"/*LIGHTCORE*/": core, "/*GARDEN*/": rom, "/*KITFILES*/": kit_json}
    for marker in tokens:
        if template.count(marker) != 1:
            sys.exit(f'editor.src.html must contain {marker} exactly once')
    pattern = re.compile('|'.join(re.escape(k) for k in tokens))
    page = pattern.sub(lambda m: tokens[m.group(0)], template)
    _write_text_atomic(here.parent / "editor.html", page)
    print("editor.html,", len(page) // 1024, "KB")

if __name__ == '__main__':
    main()
