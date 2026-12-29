#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
"""Developer lifecycle regression suite for the Lamplit v2 live-light kit.

Runs three checks from the repository root (no external ROM assets required):
  1. Compiles and runs kit/test_lifecycle.c against emulator/core/light.c and
     the exact source of kit/gbdk/light.c (with only ADDR/DATA MMIO macros
     redirected to host bus stubs in a temporary directory).
  2. Executes every routine in kit/rgbds/light.asm (with constants from
     kit/rgbds/light.inc) in a faithful SM83 micro-interpreter against mocked
     $FF78/$FF79 registers for format-1, absent ($FF), and unsupported ($4C/$02,
     $4C/$00) consoles.
  3. Verifies static contracts across GBDK and RGBDS kits (exports, constants,
     register clobber safety, and page-boundary pointer arithmetic).
"""
from pathlib import Path
import re
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent.parent
KIT = ROOT / 'kit'
EMU_CORE = ROOT / 'emulator' / 'core'


def transform_gbdk_light_c(src: str) -> str:
    """Redirect only the ADDR/DATA MMIO macros in kit/gbdk/light.c to C mocks."""
    out = []
    addr_re = re.compile(r'^#define\s+ADDR\b.*$')
    data_re = re.compile(r'^#define\s+DATA\b.*$')
    saw_addr = False
    saw_data = False
    for line in src.splitlines():
        if addr_re.match(line):
            saw_addr = True
            out.append('extern uint8_t mock_addr_read(void);')
            out.append('extern void mock_addr_write(uint8_t v);')
            continue
        if data_re.match(line):
            saw_data = True
            out.append('extern uint8_t mock_data_read(void);')
            out.append('extern void mock_data_write(uint8_t v);')
            continue
        # Separate inline comment so regexes only touch code
        code, sep, comment = line.partition('//')
        code = re.sub(r'\bDATA\s*=(?!=)\s*([^;]+);', r'mock_data_write((uint8_t)(\1));', code)
        code = re.sub(r'\bADDR\s*=(?!=)\s*([^;]+);', r'mock_addr_write((uint8_t)(\1));', code)
        code = re.sub(r'\bDATA\b', 'mock_data_read()', code)
        code = re.sub(r'\bADDR\b', 'mock_addr_read()', code)
        out.append(code + sep + comment)
    if not (saw_addr and saw_data):
        raise AssertionError('Expected #define ADDR and #define DATA in kit/gbdk/light.c')
    out.extend([
        '',
        '_Static_assert(sizeof(light_table_t) == 132, "light_table_t must be 132 bytes");',
        '_Static_assert(LIGHT_OFF_ONE == 0 && LIGHT_ON_ONE == 1, "one-set constants");',
        '_Static_assert(LIGHT_OFF_TWO == 2 && LIGHT_ON_TWO == 3 && LIGHT_ON == 3, "two-set constants");',
    ])
    return '\n'.join(out) + '\n'


def run_gbdk_and_emulator_tests() -> None:
    light_c_src = (KIT / 'gbdk' / 'light.c').read_text(encoding='utf-8')
    host_src = transform_gbdk_light_c(light_c_src)
    with tempfile.TemporaryDirectory(prefix='lamplit-lifecycle-') as tmp:
        tmp_path = Path(tmp)
        host_c = tmp_path / 'light_gbdk_host.c'
        host_c.write_text(host_src, encoding='utf-8')
        emu_o = tmp_path / 'emu_light.o'
        host_o = tmp_path / 'gbdk_light.o'
        bin_path = tmp_path / 'test_lifecycle'

        common = [
            'gcc', '-O2', '-std=c99', '-Wall', '-Wextra', '-Werror',
            '-fsanitize=address,undefined', '-fno-sanitize-recover=all',
        ]
        subprocess.run(
            [*common, '-c', str(EMU_CORE / 'light.c'), '-o', str(emu_o)],
            check=True,
        )
        subprocess.run(
            [*common, '-std=c11', f'-I{KIT / "gbdk"}', '-c', str(host_c), '-o', str(host_o)],
            check=True,
        )
        subprocess.run(
            [*common, f'-I{EMU_CORE}', str(KIT / 'test_lifecycle.c'),
             str(emu_o), str(host_o), '-lm', '-o', str(bin_path)],
            check=True,
        )
        subprocess.run([str(bin_path)], check=True)


# ---- Faithful SM83 micro-interpreter for kit/rgbds/light.asm
def parse_rgbds_inc(path: Path) -> dict[str, int]:
    defs: dict[str, int] = {}
    for raw in path.read_text(encoding='utf-8').splitlines():
        line = raw.split(';', 1)[0].strip()
        m = re.match(r'^DEF\s+([A-Za-z_][A-Za-z0-9_]*)\s+EQU\s+(.+)$', line, re.I)
        if not m:
            continue
        name, expr = m.group(1), m.group(2).strip()
        defs[name] = eval_expr(expr, defs)
    return defs


def eval_expr(expr: str, defs: dict[str, int]) -> int:
    expr = expr.strip()
    low = re.fullmatch(r'LOW\((.+)\)', expr, re.I)
    if low:
        return eval_expr(low.group(1), defs) & 0xFF
    py = re.sub(r'\$([0-9A-Fa-f]+)', r'0x\1', expr)
    if not re.fullmatch(r'[A-Za-z0-9_+\-*/()\s]+', py):
        raise ValueError(f'Unsupported RGBDS expression: {expr!r}')
    return int(eval(py, {'__builtins__': {}}, defs))


def parse_rgbds_asm(path: Path):
    """Return (instructions, labels, exports) from kit/rgbds/light.asm."""
    insns = []
    labels: dict[str, int] = {}
    exports: set[str] = set()
    cur_global = None
    lines: list[str] = []
    rept = None  # (count, first line of the body)
    for raw in path.read_text(encoding='utf-8').splitlines():
        word = raw.split(';', 1)[0].split()
        if word[:1] == ['REPT']:
            assert rept is None, 'nested REPT'
            rept = (int(word[1]), len(lines))
        elif word[:1] == ['ENDR']:
            lines += lines[rept[1]:] * (rept[0] - 1)
            rept = None
        else:
            lines.append(raw)
    for raw in lines:
        line = raw.split(';', 1)[0].strip()
        if not line:
            continue
        if re.match(r'^(INCLUDE|PUSHS|POPS|SECTION)\b', line, re.I):
            continue
        m_lbl = re.match(r'^([.A-Za-z_][A-Za-z0-9_.]*?)(::|:)?$', line)
        is_col0 = raw[:1] not in (' ', '\t')
        if m_lbl and ' ' not in line and '\t' not in line and (m_lbl.group(2) is not None or is_col0):
            name, colon = m_lbl.group(1), m_lbl.group(2)
            if name.startswith('.'):
                if cur_global is None:
                    raise AssertionError(f'Local label {name} without global label')
                full = f'{cur_global}{name}'
            else:
                cur_global = name
                full = name
                if colon == '::':
                    exports.add(name)
            labels[full] = len(insns)
            continue
        parts = line.split(None, 1)
        op = parts[0].lower()
        ops = [o.strip() for o in parts[1].split(',')] if len(parts) > 1 else []
        insns.append((cur_global, op, ops, line))
    return insns, labels, exports


class SM83Bus:
    def __init__(self, ff78: int, ff79: int):
        self.ff78 = ff78
        self.ff79 = ff79
        self.ptr = 0
        self.table: dict[int, int] = {}
        self.addr_reads = 0
        self.data_reads = 0
        self.addr_writes = 0
        self.data_writes = 0
        self.log: list[tuple[str, int | None, int]] = []  # ('addr'|'data', table_addr, val)

    def read(self, port: int) -> int:
        if port == 0xFF78:
            self.addr_reads += 1
            return self.ff78
        if port == 0xFF79:
            self.data_reads += 1
            return self.ff79
        raise AssertionError(f'Unexpected MMIO read at ${port:04X}')

    def write(self, port: int, val: int) -> None:
        val &= 0xFF
        if port == 0xFF78:
            self.addr_writes += 1
            self.log.append(('addr', None, val))
            if self.ff78 == 0x4C and self.ff79 == 0x01:
                self.ptr = val
            return
        if port == 0xFF79:
            self.data_writes += 1
            self.log.append(('data', self.ptr, val))
            if self.ff78 == 0x4C and self.ff79 == 0x01:
                if 0x40 <= self.ptr <= 0xC3:
                    self.table[self.ptr] = val
                self.ptr = (self.ptr + 1) & 0xFF
            return
        raise AssertionError(f'Unexpected MMIO write at ${port:04X}')


def cycles(op: str, ops: list[str], taken: bool) -> int:
    """M-cycles of the instructions the kit uses. A picture's VBlank has 1,140 of them at normal speed."""
    if op == 'call':
        return 6
    if op == 'jr':
        return 3 if taken else 2
    if op == 'ret':
        return 4 if not ops else 5 if taken else 2
    if op in ('push', 'pop'):
        return 4 if op == 'push' else 3
    if op == 'ldh':
        return 2 if '[c]' in ops else 3
    if op == 'ld' and ops[1].startswith('['):
        return 2
    return 1 if all(o in ('a', 'b', 'c', 'd', 'e', 'h', 'l') for o in ops) else 2


def run_sm83(insns, labels, defs, entry: str, bus: SM83Bus, mem: dict[int, int], regs: dict[str, int]):
    a = regs.get('a', 0xAA) & 0xFF
    b = regs.get('b', 0xBB) & 0xFF
    c = regs.get('c', 0xCC) & 0xFF
    d = regs.get('d', 0xDD) & 0xFF
    e = regs.get('e', 0xEE) & 0xFF
    h = (regs.get('hl', 0x1234) >> 8) & 0xFF
    l = regs.get('hl', 0x1234) & 0xFF
    zf = regs.get('zf', 0)
    cf = regs.get('cf', 0)
    stack: list[int] = []
    sent = -9999
    stack.append(sent)
    pc = labels[entry]
    steps = 0
    spent = 0

    def resolve_lbl(cur_g, target):
        if target.startswith('.'):
            return labels[f'{cur_g}{target}']
        return labels[target]

    def resolve_mem(expr: str) -> int:
        if expr == 'hl':
            return (h << 8) | l
        if expr == 'hl+':
            addr = (h << 8) | l
            nxt = (addr + 1) & 0xFFFF
            return addr  # increment handled by caller
        inner = expr.strip()
        if inner == 'c':  # ldh [c], a
            return 0xFF00 | c
        if inner in defs:
            return defs[inner]
        return eval_expr(inner, defs)

    def get_r(name: str) -> int:
        return {'a': a, 'b': b, 'c': c, 'd': d, 'e': e, 'h': h, 'l': l}[name]

    while pc != sent:
        steps += 1
        if steps > 10000:
            raise AssertionError(f'SM83 loop overrun in {entry}')
        cur_g, op, ops, raw = insns[pc]
        pc += 1
        cond = ops[0] if op in ('jr', 'ret') and ops and ops[0] in ('z', 'nz') else None
        spent += cycles(op, ops, cond is None or (cond == 'z') == bool(zf))

        if op == 'ld':
            dst, src = ops
            if src.startswith('[') and src.endswith(']'):
                inner = src[1:-1].strip()
                addr = resolve_mem(inner)
                val = mem.get(addr, 0)
                if inner == 'hl+':
                    nxt = (addr + 1) & 0xFFFF
                    h, l = (nxt >> 8) & 0xFF, nxt & 0xFF
            elif src in ('a', 'b', 'c', 'd', 'e', 'h', 'l'):
                val = get_r(src)
            else:
                val = eval_expr(src, defs) & 0xFF
            if dst == 'a': a = val
            elif dst == 'b': b = val
            elif dst == 'c': c = val
            elif dst == 'd': d = val
            elif dst == 'e': e = val
            elif dst == 'h': h = val
            elif dst == 'l': l = val
            else: raise AssertionError(f'Unsupported ld dst in {raw!r}')
        elif op == 'ldh':
            dst, src = ops
            if src.startswith('[') and src.endswith(']'):
                port = resolve_mem(src[1:-1])
                if dst != 'a':
                    raise AssertionError(f'Unsupported ldh src in {raw!r}')
                a = bus.read(port)
            elif dst.startswith('[') and dst.endswith(']'):
                port = resolve_mem(dst[1:-1])
                if src != 'a':
                    raise AssertionError(f'Unsupported ldh dst in {raw!r}')
                bus.write(port, a)
            else:
                raise AssertionError(f'Unsupported ldh in {raw!r}')
        elif op == 'add':
            assert ops[0] == 'a'
            val = get_r(ops[1]) if ops[1] in ('a', 'b', 'c', 'd', 'e', 'h', 'l') else eval_expr(ops[1], defs) & 0xFF
            res = a + val
            cf = 1 if res > 0xFF else 0
            a = res & 0xFF
            zf = 1 if a == 0 else 0
        elif op == 'adc':
            assert ops[0] == 'a'
            val = get_r(ops[1]) if ops[1] in ('a', 'b', 'c', 'd', 'e', 'h', 'l') else eval_expr(ops[1], defs) & 0xFF
            res = a + val + cf
            cf = 1 if res > 0xFF else 0
            a = res & 0xFF
            zf = 1 if a == 0 else 0
        elif op == 'sub':
            val = get_r(ops[0]) if ops[0] in ('a', 'b', 'c', 'd', 'e', 'h', 'l') else eval_expr(ops[0], defs) & 0xFF
            res = a - val
            cf = 1 if res < 0 else 0
            a = res & 0xFF
            zf = 1 if a == 0 else 0
        elif op == 'cp':
            val = get_r(ops[0]) if ops[0] in ('a', 'b', 'c', 'd', 'e', 'h', 'l') else eval_expr(ops[0], defs) & 0xFF
            zf = 1 if a == val else 0
            cf = 1 if a < val else 0
        elif op == 'and':
            val = get_r(ops[0]) if ops[0] in ('a', 'b', 'c', 'd', 'e', 'h', 'l') else eval_expr(ops[0], defs) & 0xFF
            a &= val
            zf = 1 if a == 0 else 0
            cf = 0
        elif op == 'or':
            val = get_r(ops[0]) if ops[0] in ('a', 'b', 'c', 'd', 'e', 'h', 'l') else eval_expr(ops[0], defs) & 0xFF
            a |= val
            zf = 1 if a == 0 else 0
            cf = 0
        elif op == 'xor':
            val = get_r(ops[0]) if ops[0] in ('a', 'b', 'c', 'd', 'e', 'h', 'l') else eval_expr(ops[0], defs) & 0xFF
            a ^= val
            zf = 1 if a == 0 else 0
            cf = 0
        elif op == 'dec':
            assert ops[0] == 'b'
            b = (b - 1) & 0xFF
            zf = 1 if b == 0 else 0
        elif op == 'inc':
            assert ops[0] == 'a'
            a = (a + 1) & 0xFF
            zf = 1 if a == 0 else 0
        elif op == 'push':
            if ops[0] == 'hl':
                stack.append((h << 8) | l)
            elif ops[0] == 'bc':
                stack.append((b << 8) | c)
            elif ops[0] == 'af':
                stack.append((a << 8) | (zf << 7) | (cf << 4))
            else:
                raise AssertionError(f'Unsupported push in {raw!r}')
        elif op == 'pop':
            val = stack.pop()
            if ops[0] == 'hl':
                h, l = (val >> 8) & 0xFF, val & 0xFF
            elif ops[0] == 'bc':
                b, c = (val >> 8) & 0xFF, val & 0xFF
            elif ops[0] == 'af':
                a = (val >> 8) & 0xFF
                zf = (val >> 7) & 1
                cf = (val >> 4) & 1
            else:
                raise AssertionError(f'Unsupported pop in {raw!r}')
        elif op == 'jr':
            if len(ops) == 1:
                pc = resolve_lbl(cur_g, ops[0])
            else:
                cond, tgt = ops
                if (cond == 'nz' and not zf) or (cond == 'z' and zf):
                    pc = resolve_lbl(cur_g, tgt)
        elif op == 'call':
            stack.append(pc)
            pc = resolve_lbl(cur_g, ops[0])
        elif op == 'ret':
            if len(ops) == 0:
                pc = stack.pop()
            else:
                cond = ops[0]
                if (cond == 'z' and zf) or (cond == 'nz' and not zf):
                    pc = stack.pop()
        else:
            raise AssertionError(f'Unsupported SM83 instruction: {raw!r}')

    if stack:
        raise AssertionError(f'Unbalanced stack after {entry}: {stack}')
    return {'a': a, 'b': b, 'c': c, 'd': d, 'e': e, 'hl': (h << 8) | l, 'zf': zf, 'cf': cf, 'cycles': spent}


def run_rgbds_sm83_tests() -> None:
    defs = parse_rgbds_inc(KIT / 'rgbds' / 'light.inc')
    insns, labels, exports = parse_rgbds_asm(KIT / 'rgbds' / 'light.asm')

    expected_exports = {
        'LightSet', 'LightSetOne', 'LightFound',
        'LightMark', 'LightAmbient', 'LightControl', 'LightOff', 'LightOn',
    }
    assert expected_exports.issubset(exports), f'Missing exports: {expected_exports - exports}'
    assert defs['LIGHT_TABLE_SIZE'] == 132
    assert defs['LIGHT_ONE_TABLE_SIZE'] == 68
    assert (defs['LIGHT_OFF_ONE'], defs['LIGHT_ON_ONE'], defs['LIGHT_OFF_TWO'], defs['LIGHT_ON_TWO'], defs['LIGHT_ON']) == (0, 1, 2, 3, 3)

    # Check jr distance hygiene (approximate worst-case 4 bytes per instruction)
    for idx, (cur_g, op, ops, raw) in enumerate(insns):
        if op == 'jr':
            tgt = ops[-1]
            tgt_idx = labels[f'{cur_g}{tgt}'] if tgt.startswith('.') else labels[tgt]
            assert abs(tgt_idx - idx) * 4 < 120, f'jr target too far for safety: {raw}'

    checks = 0

    def assert_eq(got, want, msg):
        nonlocal checks
        checks += 1
        if got != want:
            raise AssertionError(f'{msg}: got {got!r}, want {want!r}')

    # 1. Present format 1 ($4C/$01)
    bus = SM83Bus(0x4C, 0x01)
    r = run_sm83(insns, labels, defs, 'LightFound', bus, {}, {'b': 0x11, 'c': 0x22, 'd': 0x33, 'e': 0x44, 'hl': 0x2345})
    assert_eq((r['a'], r['zf']), (1, 0), 'LightFound format 1 returns a=1, nz')
    assert_eq((r['b'], r['c'], r['d'], r['e'], r['hl']), (0x11, 0x22, 0x33, 0x44, 0x2345), 'LightFound preserves bc,de,hl')
    assert_eq((bus.addr_reads, bus.data_reads, bus.addr_writes, bus.data_writes), (1, 1, 0, 0), 'LightFound I/O counts')

    # LightSet with all four control bytes and crossing a 256-byte page boundary (0x20F0 + 131 = 0x2173)
    for ctrl in (0, 1, 2, 3):
        base = 0x20F0
        table = [((i * 7) + 3) & 0xFF for i in range(131)] + [ctrl]
        mem = {base + i: v for i, v in enumerate(table)}
        bus = SM83Bus(0x4C, 0x01)
        r = run_sm83(insns, labels, defs, 'LightSet', bus, mem, {'b': 0x44, 'c': 0x55, 'd': 0x66, 'e': 0x77, 'hl': base})
        assert_eq((r['a'], r['zf']), (1, 0), f'LightSet ctrl={ctrl} returns a=1, nz')
        assert_eq((r['b'], r['c'], r['d'], r['e']), (0x44, 0x55, 0x66, 0x77), f'LightSet ctrl={ctrl} preserves bc,de')
        assert_eq(r['hl'], base + 132, f'LightSet ctrl={ctrl} leaves hl after the table')
        assert_eq(bus.log[0], ('addr', None, 0x40), f'LightSet ctrl={ctrl} addresses $40')
        assert_eq([(at, v) for (_, at, v) in bus.log[1:]], list(zip(range(0x40, 0xC4), table)), f'LightSet ctrl={ctrl} writes the table in order, $C3 last')
        assert_eq(bus.table[0xC3], ctrl, f'LightSet ctrl={ctrl} final $C3')
        assert_eq(r['cycles'] + 6 <= 800, True, f'LightSet and its call take {r["cycles"] + 6} M-cycles, 800 leave room for more in a VBlank of 1,140')

    # LightSetOne (68 bytes, over a table with two sets)
    base = 0x30D0
    t68 = [((i * 5) + 1) & 0xFF for i in range(67)] + [1]
    mem = {base + i: v for i, v in enumerate(t68)}
    bus = SM83Bus(0x4C, 0x01)
    bus.table[0xC3] = 3
    r = run_sm83(insns, labels, defs, 'LightSetOne', bus, mem, {'b': 0x44, 'c': 0x55, 'd': 0x66, 'e': 0x77, 'hl': base})
    assert_eq((r['a'], r['zf']), (1, 0), 'LightSetOne returns a=1, nz')
    assert_eq((r['b'], r['c'], r['d'], r['e']), (0x44, 0x55, 0x66, 0x77), 'LightSetOne preserves bc,de')
    assert_eq(bus.log[0], ('addr', None, 0x80), 'LightSetOne addresses $80')
    assert_eq([(at, v) for (_, at, v) in bus.log[1:]], list(zip(range(0x80, 0xC4), t68)), 'LightSetOne writes the table in order, $C3 last')
    assert_eq(bus.table[0xC3], 1, 'LightSetOne final $C3 == $01')

    # LightMark, LightAmbient, LightControl, LightOff, LightOn
    bus = SM83Bus(0x4C, 0x01)
    r = run_sm83(insns, labels, defs, 'LightMark', bus, {}, {'b': 0x85, 'c': 0x8A, 'd': 0x33, 'e': 0x44, 'hl': 0x2222})
    assert_eq(bus.log, [('addr', None, 0x85), ('data', 0x85, 0x8A)], 'LightMark writes mark')
    assert_eq((r['b'], r['c'], r['d'], r['e'], r['hl']), (0x85, 0x8A, 0x33, 0x44, 0x2222), 'LightMark preserves bc,de,hl')

    bus = SM83Bus(0x4C, 0x01)
    r = run_sm83(insns, labels, defs, 'LightAmbient', bus, {}, {'b': 9, 'c': 12, 'd': 26, 'e': 0x44, 'hl': 0x2222})
    assert_eq(bus.log, [('addr', None, 0xC0), ('data', 0xC0, 9), ('data', 0xC1, 12), ('data', 0xC2, 26)], 'LightAmbient writes RGB')
    assert_eq((r['b'], r['c'], r['d'], r['e'], r['hl']), (9, 12, 26, 0x44, 0x2222), 'LightAmbient preserves bc,de,hl')

    for ctrl in (0, 1, 2, 3):
        bus = SM83Bus(0x4C, 0x01)
        r = run_sm83(insns, labels, defs, 'LightControl', bus, {}, {'a': ctrl, 'b': 0x11, 'c': 0x22, 'd': 0x33, 'e': 0x44, 'hl': 0x5566})
        assert_eq(bus.log, [('addr', None, 0xC3), ('data', 0xC3, ctrl)], f'LightControl({ctrl}) writes $C3')
        assert_eq((r['b'], r['c'], r['d'], r['e'], r['hl']), (0x11, 0x22, 0x33, 0x44, 0x5566), f'LightControl({ctrl}) preserves bc,de,hl')

    bus = SM83Bus(0x4C, 0x01)
    r = run_sm83(insns, labels, defs, 'LightOff', bus, {}, {'b': 0x11, 'c': 0x22, 'd': 0x33, 'e': 0x44, 'hl': 0x5566})
    assert_eq(bus.log, [('addr', None, 0xC3), ('data', 0xC3, 0)], 'LightOff writes $00')
    assert_eq((r['b'], r['c'], r['d'], r['e'], r['hl']), (0x11, 0x22, 0x33, 0x44, 0x5566), 'LightOff preserves bc,de,hl')

    bus = SM83Bus(0x4C, 0x01)
    r = run_sm83(insns, labels, defs, 'LightOn', bus, {}, {'b': 0x11, 'c': 0x22, 'd': 0x33, 'e': 0x44, 'hl': 0x5566})
    assert_eq(bus.log, [('addr', None, 0xC3), ('data', 0xC3, 3)], 'LightOn writes $03')
    assert_eq((r['b'], r['c'], r['d'], r['e'], r['hl']), (0x11, 0x22, 0x33, 0x44, 0x5566), 'LightOn preserves bc,de,hl')

    # The flags survive on a console with the light part too
    for routine in ('LightMark', 'LightAmbient', 'LightControl', 'LightOff', 'LightOn'):
        for zf, cf in ((0, 0), (0, 1), (1, 0), (1, 1)):
            r = run_sm83(insns, labels, defs, routine, SM83Bus(0x4C, 0x01), {}, {'a': 2, 'b': 0x85, 'zf': zf, 'cf': cf})
            assert_eq((r['zf'], r['cf']), (zf, cf), f'{routine} preserves the flags')

    # 2. Absent ($FF) and unsupported format ($4C/$02, $4C/$00): ZERO writes across EVERY routine
    sample_mem = {0x2000 + i: i & 0xFF for i in range(132)}
    for name, ff78, ff79 in (('absent', 0xFF, 0xFF), ('format2', 0x4C, 0x02), ('format0', 0x4C, 0x00)):
        for routine in ('LightFound', 'LightSet', 'LightSetOne', 'LightMark', 'LightAmbient', 'LightControl', 'LightOff', 'LightOn'):
            bus = SM83Bus(ff78, ff79)
            r = run_sm83(insns, labels, defs, routine, bus, sample_mem, {'a': 2, 'b': 0x85, 'c': 0x8A, 'd': 26, 'e': 0x44, 'hl': 0x2000})
            assert_eq((bus.addr_writes, bus.data_writes), (0, 0), f'{name} {routine} makes ZERO writes')
            if routine in ('LightFound', 'LightSet', 'LightSetOne'):
                assert_eq((r['a'], r['zf']), (0, 1), f'{name} {routine} returns a=0, z')
            for zf, cf in ((0, 0), (0, 1), (1, 0), (1, 1)):  # callers written for 1.0 may rely on the flags
                again = run_sm83(insns, labels, defs, routine, SM83Bus(ff78, ff79), sample_mem, {'a': 2, 'b': 0x85, 'c': 0x8A, 'd': 26, 'e': 0x44, 'hl': 0x2000, 'zf': zf, 'cf': cf})
                assert_eq([again[k] for k in ('b', 'c', 'd', 'e', 'hl')], [0x85, 0x8A, 26, 0x44, 0x2000], f'{name} {routine} preserves bc,de,hl')
                if routine not in ('LightFound', 'LightSet', 'LightSetOne'):
                    assert_eq((again['zf'], again['cf']), (zf, cf), f'{name} {routine} preserves the flags')
            if ff78 != 0x4C:
                assert_eq(bus.data_reads, 0, f'{name} {routine} must not read $FF79')
            else:
                assert_eq(bus.data_reads, 1, f'{name} {routine} checks $FF79 once')

    print(f'kit lifecycle SM83 checks passed ({checks} checks)')


def main() -> int:
    run_gbdk_and_emulator_tests()
    run_rgbds_sm83_tests()
    return 0


if __name__ == '__main__':
    sys.exit(main())
