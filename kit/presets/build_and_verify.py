#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
"""Generate and verify curated Lamplit 2.0 developer .table presets.

Usage:
  python3 kit/presets/build_and_verify.py              # generate .table files and verify all with light.c
  python3 kit/presets/build_and_verify.py --verify-only  # check existing .table files match presets.json + verify
"""
import argparse
import json
import pathlib
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
REPO = HERE.parent.parent
MANIFEST = HERE / 'presets.json'
LIGHT_C = REPO / 'emulator' / 'core' / 'light.c'
LIGHT_INC_DIR = REPO / 'emulator' / 'core'
VERIFIER_C = HERE / 'verify_presets.c'

PLAIN = 0x0F


def _encode_group(group, label):
    out = []
    for pal in range(8):
        key = str(pal)
        if key not in group:
            raise ValueError(f'{label}: missing palette {pal}')
        entry = group[key]
        marks = entry['marks']
        if len(marks) != 4:
            raise ValueError(f'{label} palette {pal}: expected 4 marks, got {len(marks)}')
        for c_idx, tok in enumerate(marks):
            if not isinstance(tok, str) or len(tok) != 2:
                raise ValueError(f'{label} palette {pal} color {c_idx}: invalid mark {tok!r}')
            val = int(tok, 16)
            if not (0 <= val <= 0xFF):
                raise ValueError(f'{label} palette {pal} color {c_idx}: out of range {val}')
            out.append(val)
    return out


def encode_preset(preset):
    """Encode one presets.json entry into its exact 68-byte or 132-byte .table payload."""
    size = preset['size']
    ctrl = preset['control']
    ambient = preset['ambient']
    if size not in (68, 132):
        raise ValueError(f"{preset['id']}: invalid size {size} (must be 68 or 132)")
    if ctrl & ~0x03:
        raise ValueError(f"{preset['id']}: upper control bits must be 0, got 0x{ctrl:02X}")
    expected_ctrl = 0x03 if size == 132 else 0x01
    if ctrl != expected_ctrl:
        raise ValueError(f"{preset['id']}: control 0x{ctrl:02X} does not match size {size} (expected 0x{expected_ctrl:02X})")
    if len(ambient) != 3 or any(not isinstance(v, int) or not (0 <= v <= 255) for v in ambient):
        raise ValueError(f"{preset['id']}: invalid ambient {ambient!r}")

    data = bytearray()
    if size == 132:
        if 'second' not in preset:
            raise ValueError(f"{preset['id']}: 132-byte preset missing 'second' mark set")
        data.extend(_encode_group(preset['second']['bg'], f"{preset['id']}.second.bg"))
        data.extend(_encode_group(preset['second']['obj'], f"{preset['id']}.second.obj"))
    elif 'second' in preset:
        raise ValueError(f"{preset['id']}: 68-byte preset must not define 'second' mark set")

    data.extend(_encode_group(preset['first']['bg'], f"{preset['id']}.first.bg"))
    data.extend(_encode_group(preset['first']['obj'], f"{preset['id']}.first.obj"))
    data.extend(ambient)
    data.append(ctrl)
    if len(data) != size:
        raise AssertionError(f"{preset['id']}: encoded {len(data)} bytes, expected {size}")
    return bytes(data)


def validate_table_bytes(table, name):
    """Validate structural invariants of a raw 68-byte or 132-byte .table payload."""
    errors = []
    if len(table) not in (68, 132):
        return [f'{name}: size {len(table)} not in (68, 132)']
    ctrl = table[-1]
    if ctrl & ~0x03:
        errors.append(f'{name}: control byte 0x{ctrl:02X} has non-zero upper bits')
    want_ctrl = 0x03 if len(table) == 132 else 0x01
    if ctrl != want_ctrl:
        errors.append(f'{name}: control byte 0x{ctrl:02X} != expected 0x{want_ctrl:02X} for {len(table)}B table')

    first_off = 64 if len(table) == 132 else 0
    first_marks = table[first_off:first_off + 64]
    emitters = [m for m in first_marks if m != PLAIN and (m >> 4) > 0]
    occluders = [m for m in first_marks if m != PLAIN and (m & 0x0F) > 0]
    if not emitters:
        errors.append(f'{name}: first set has no emitters')
    if not occluders:
        errors.append(f'{name}: first set has no occluders')

    # BG7 (offset 28..31) and OBJ7 (offset 60..63) should stay plain $0F HUD defaults.
    for bank, off in (('first_bg7', first_off + 28), ('first_obj7', first_off + 60)):
        if list(table[off:off + 4]) != [PLAIN] * 4:
            errors.append(f'{name}: {bank} is not all $0F plain ({table[off:off + 4].hex()})')
    if len(table) == 132:
        for bank, off in (('second_bg7', 28), ('second_obj7', 60)):
            if list(table[off:off + 4]) != [PLAIN] * 4:
                errors.append(f'{name}: {bank} is not all $0F plain ({table[off:off + 4].hex()})')
    return errors


def pack_rgb15(rgb):
    r, g, b = rgb
    return (r & 31) | ((g & 31) << 5) | ((b & 31) << 10)


def pick_probe_labels(table):
    """Select strongest emitter, neutral floor, strongest occluder, plain HUD, and optional set2 emitter."""
    first_off = 64 if len(table) == 132 else 0
    first = table[first_off:first_off + 64]

    # Pick strongest pure/highest-glow emitter from first set.
    emit_candidates = [
        ((m >> 4), -(m & 0x0F), idx)
        for idx, m in enumerate(first)
        if m != PLAIN and (m >> 4) > 0
    ]
    emit_candidates.sort(reverse=True)
    l_emit = emit_candidates[0][2]

    # Pick a neutral floor label (mark == 0x00), preferring BG0 color 1.
    l_floor = next((idx for idx in (1, 0, 2, 3) if first[idx] == 0), None)
    if l_floor is None:
        l_floor = next(idx for idx, m in enumerate(first) if m == 0)

    # Pick strongest non-emissive occluder from first set.
    occl_candidates = [
        ((m & 0x0F), idx)
        for idx, m in enumerate(first)
        if m != PLAIN and (m >> 4) == 0 and (m & 0x0F) > 0
    ]
    occl_candidates.sort(reverse=True)
    l_occl = occl_candidates[0][1]

    # HUD plain $0F slot (BG7 color 1).
    l_hud = 7 * 4 + 1
    assert first[l_hud] == PLAIN

    l_emit2 = None
    if len(table) == 132:
        second = table[0:64]
        # Prefer a second-set emitter whose first-set counterpart is non-emissive (tests identical-RGB split).
        set2_candidates = [
            (1 if (first[idx] >> 4) == 0 else 0, (m >> 4), -(m & 0x0F), 64 + idx)
            for idx, m in enumerate(second)
            if m != PLAIN and (m >> 4) > 0
        ]
        if set2_candidates:
            set2_candidates.sort(reverse=True)
            l_emit2 = set2_candidates[0][3]

    return l_emit, l_floor, l_occl, l_hud, l_emit2


def compile_verifier(tmpdir):
    light_o = tmpdir / 'light.o'
    verifier_bin = tmpdir / 'verify_presets'
    subprocess.run(
        [
            'gcc', '-O2', '-std=c99', '-Wall', '-Wextra', '-Werror',
            '-fsanitize=address,undefined', '-fno-sanitize-recover=all',
            f'-I{LIGHT_INC_DIR}', '-c', str(LIGHT_C), '-o', str(light_o),
        ],
        check=True,
    )
    subprocess.run(
        [
            'gcc', '-O2', '-std=c99', '-Wall', '-Wextra', '-Werror',
            '-fsanitize=address,undefined', '-fno-sanitize-recover=all',
            f'-I{LIGHT_INC_DIR}', str(VERIFIER_C), str(light_o), '-lm', '-o', str(verifier_bin),
        ],
        check=True,
    )
    return verifier_bin


def load_manifest():
    return json.loads(MANIFEST.read_text(encoding='utf-8'))


def run_build_and_verify(verify_only=False, verbose=True):
    manifest = load_manifest()
    presets = manifest['presets']
    all_errors = []

    with tempfile.TemporaryDirectory(prefix='lamplit-presets-') as td:
        tmpdir = pathlib.Path(td)
        verifier_bin = compile_verifier(tmpdir)
        for p in presets:
            encoded = encode_preset(p)
            out_path = HERE / p['file']
            if verify_only:
                if not out_path.is_file():
                    all_errors.append(f"missing {p['file']}")
                    continue
                actual = out_path.read_bytes()
                if actual != encoded:
                    all_errors.append(f"{p['file']} does not match presets.json byte-for-byte")
                    continue
            else:
                out_path.write_bytes(encoded)
                actual = encoded

            errs = validate_table_bytes(actual, p['file'])
            if errs:
                all_errors.extend(errs)
                continue

            l_emit, l_floor, l_occl, l_hud, l_emit2 = pick_probe_labels(actual)
            tc = p['test_colors']
            cmd = [
                str(verifier_bin),
                str(out_path),
                str(l_emit), str(l_floor), str(l_occl), str(l_hud),
                str(pack_rgb15(tc['emitter'])),
                str(pack_rgb15(tc['floor'])),
                str(pack_rgb15(tc['occluder'])),
                str(pack_rgb15(tc['hud'])),
            ]
            if l_emit2 is not None:
                cmd.append(str(l_emit2))
            res = subprocess.run(cmd, capture_output=True, text=True)
            if verbose:
                if res.stdout:
                    print(res.stdout, end='')
                if res.stderr:
                    print(res.stderr, end='', file=sys.stderr)
            if res.returncode != 0:
                all_errors.append(f"{p['file']}: C verifier exited with {res.returncode}")

    return all_errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--verify-only', action='store_true',
                        help='Do not write .table files; verify existing files match presets.json.')
    args = parser.parse_args()
    errors = run_build_and_verify(verify_only=args.verify_only, verbose=True)
    if errors:
        for e in errors:
            print(f'ERROR: {e}', file=sys.stderr)
        sys.exit(1)
    print(f'ok: {len(load_manifest()["presets"])} presets verified')


if __name__ == '__main__':
    main()
