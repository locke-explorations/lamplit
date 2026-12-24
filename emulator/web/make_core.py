# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
"""Joins the compiled emulator, its license and the calls in api.js: python3 make_core.py module.js lightcore.js"""
import pathlib, sys
here = pathlib.Path(__file__).resolve().parent
module = pathlib.Path(sys.argv[1]).read_text()
module = module[:module.index("if (typeof exports === 'object'")]
license = (here / '../LICENSE').read_text()
license = license[license.index('Copyright (c) 2015'):].strip()
top = ('/* SameBoy 1.0.5 by Lior Halphon with the light part, compiled to WebAssembly.\n'
       '   The calls are explained at the end of this file and in README.md.\n\n' + license + '\n*/\n')
pathlib.Path(sys.argv[2]).write_text(top + module + (here / 'api.js').read_text())
