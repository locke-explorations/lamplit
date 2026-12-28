# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
"""Joins the compiled emulator, its license and the calls in api.js: python3 make_core.py module.js lightcore.js"""
import os, pathlib, sys, tempfile
here = pathlib.Path(__file__).resolve().parent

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
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    module_path = pathlib.Path(sys.argv[1])
    out_path = pathlib.Path(sys.argv[2])
    if not module_path.is_file():
        sys.exit(f'Missing module file {module_path}')
    if out_path.is_dir():
        sys.exit(f'Output path {out_path} is a folder')
    module = module_path.read_text(encoding='utf-8')
    export_marker = "if (typeof exports === 'object'"
    if module.count(export_marker) != 1:
        sys.exit(f'{module_path}: expected {export_marker!r} once')
    module = module[:module.index(export_marker)]
    license_path = here / '../LICENSE'
    if not license_path.is_file():
        sys.exit(f'Missing {license_path}')
    license_text = license_path.read_text(encoding='utf-8')
    license_marker = 'Copyright (c) 2015'
    if license_marker not in license_text:
        sys.exit(f'LICENSE: missing {license_marker!r}')
    license_text = license_text[license_text.index(license_marker):].strip()
    if '*/' in license_text:
        sys.exit('LICENSE must not contain */')
    api_path = here / 'api.js'
    if not api_path.is_file():
        sys.exit(f'Missing {api_path}')
    api_js = api_path.read_text(encoding='utf-8')
    top = ('/* SameBoy 1.0.5 by Lior Halphon with the light part, compiled to WebAssembly.\n'
           '   The calls are explained at the end of this file and in README.md.\n\n' + license_text + '\n*/\n')
    result = top + module + api_js
    if '</script' in result.lower():
        sys.exit('lightcore.js must not contain </script')
    out_path.parent.mkdir(parents=True, exist_ok=True)
    _write_text_atomic(out_path, result)

if __name__ == '__main__':
    main()
