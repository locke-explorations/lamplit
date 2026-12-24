#!/usr/bin/env python3
"""Puts editor.html together: the page, the emulator core (lightcore.js) and the garden example, in one file.

python3 editor/build.py path/to/lightcore.js"""
import base64, pathlib, sys
here = pathlib.Path(__file__).resolve().parent
core = pathlib.Path(sys.argv[1]).read_text(encoding='utf-8')
assert "</script" not in core.lower()
rom = base64.b64encode((here.parent / "example/rgbds/garden.gbc").read_bytes()).decode()
page = (here / "editor.src.html").read_text(encoding='utf-8').replace("/*LIGHTCORE*/", core).replace("/*GARDEN*/", rom)
(here.parent / "editor.html").write_text(page, encoding='utf-8', newline='\n')
print("editor.html,", len(page) // 1024, "KB")
