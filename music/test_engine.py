# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
"""SM83 assembly verification and behavioral simulation tests for music/engine.s."""
import ast
import re
import runpy
import sys
import unittest
from pathlib import Path

MUSIC_DIR = Path(__file__).resolve().parent
if str(MUSIC_DIR) not in sys.path:
    sys.path.insert(0, str(MUSIC_DIR))

from composer import HALF, QUARTER, Song  # noqa: E402

REGS8 = {'a', 'b', 'c', 'd', 'e', 'h', 'l'}
REGS16 = {'af', 'bc', 'de', 'hl'}
CB_OPS = {'bit', 'res', 'rr', 'sla', 'srl', 'swap'}


def _eval_expr(expr, symbols):
    """Evaluate a restricted SDASGB integer expression with symbols and <(sym)/>(sym)."""
    text = expr.strip()
    if text.startswith('#'):
        text = text[1:].strip()

    def replace_lohi(match):
        op, inner = match.group(1), match.group(2)
        val = _eval_expr(inner, symbols)
        return str((val & 0xFF) if op == '<' else ((val >> 8) & 0xFF))

    text = re.sub(r'([<>])\(([^()]+)\)', replace_lohi, text)

    tree = ast.parse(text, mode='eval')

    def eval_node(node):
        if isinstance(node, ast.Expression):
            return eval_node(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, int):
            return node.value
        if isinstance(node, ast.Name):
            if node.id not in symbols:
                raise KeyError(f'undefined symbol: {node.id}')
            return symbols[node.id]
        if isinstance(node, ast.UnaryOp):
            v = eval_node(node.operand)
            if isinstance(node.op, ast.UAdd):
                return +v
            if isinstance(node.op, ast.USub):
                return -v
        if isinstance(node, ast.BinOp):
            left, right = eval_node(node.left), eval_node(node.right)
            if isinstance(node.op, ast.Add):
                return left + right
            if isinstance(node.op, ast.Sub):
                return left - right
            if isinstance(node.op, ast.Mult):
                return left * right
        raise ValueError(f'unsupported assembly expression: {expr!r}')

    return eval_node(tree)


def _split_args(arg_str):
    if not arg_str:
        return []
    return [part.strip() for part in arg_str.split(',')]


def _instr_size(op, args):
    """Return the exact SM83 machine-code size in bytes for an instruction."""
    if op in CB_OPS:
        return 2
    if op in ('cpl', 'rlca', 'rrca', 'ret', 'push', 'pop'):
        return 1
    if op == 'jr':
        return 2
    if op in ('jp', 'call'):
        return 3
    if op == 'ldh':
        return 2
    if op in ('inc', 'dec'):
        return 1
    if op in ('add', 'adc', 'sub', 'sbc', 'and', 'or', 'xor', 'cp'):
        if op == 'add' and args[0] == 'hl':
            return 1
        src = args[-1]
        return 2 if src.startswith('#') else 1
    if op == 'ld':
        dst, src = args
        if dst in REGS16:
            return 3
        if dst.startswith('(') and dst not in ('(hl)', '(hl+)', '(hl-)', '(de)'):
            return 3
        if src.startswith('(') and src not in ('(hl)', '(hl+)', '(hl-)', '(de)'):
            return 3
        if src.startswith('#'):
            return 2
        return 1
    raise ValueError(f'unknown instruction size for: {op} {args}')


class AssembledProgram:
    """Parsed and laid-out SM83 program ready for static verification and execution."""

    def __init__(self, source):
        self.symbols = {'_hour': 0xC000, '_hour_step': 0xC001}
        self.consts = {}
        self.rom = bytearray(0x8000)
        self.rom_valid = bytearray(0x8000)
        self.instructions = {}  # pc -> (op, args, next_pc, scope, line_no)
        self.jr_checks = []     # (line_no, pc, next_pc, target_label, scope)
        self._assemble(source)

    def _preprocess(self, source):
        """Strip comments, expand .rept/.endm blocks, and evaluate inline '=' assignments."""
        raw_lines = [(idx + 1, line.split(';', 1)[0].strip()) for idx, line in enumerate(source.splitlines())]
        out = []
        i = 0
        while i < len(raw_lines):
            line_no, text = raw_lines[i]
            if not text:
                i += 1
                continue
            if text.startswith('.rept'):
                count_expr = text[len('.rept'):].strip()
                count = _eval_expr(count_expr, self.consts)
                body = []
                i += 1
                while i < len(raw_lines) and raw_lines[i][1] != '.endm':
                    if raw_lines[i][1]:
                        body.append(raw_lines[i])
                    i += 1
                if i >= len(raw_lines):
                    raise ValueError(f'unterminated .rept at line {line_no}')
                for _ in range(count):
                    for b_line_no, b_text in body:
                        if '=' in b_text and not b_text.startswith('.'):
                            lhs, rhs = (p.strip() for p in b_text.split('=', 1))
                            self.consts[lhs] = _eval_expr(rhs, self.consts)
                        else:
                            # Capture mutable constants (like AT in ldh (AT), a) at expansion time.
                            expanded = b_text
                            if '(AT)' in expanded and 'AT' in self.consts:
                                expanded = expanded.replace('(AT)', f'({self.consts["AT"]})')
                            out.append((b_line_no, expanded))
                i += 1
                continue
            if '=' in text and not text.startswith('.') and ':' not in text:
                lhs, rhs = (p.strip() for p in text.split('=', 1))
                self.consts[lhs] = _eval_expr(rhs, self.consts)
                i += 1
                continue
            out.append((line_no, text))
            i += 1
        return out

    def _assemble(self, source):
        lines = self._preprocess(source)
        self.symbols.update(self.consts)

        # Two-pass layout across _CODE (0x0200+) and _CODE_1 (0x4000+).
        area_pc = {'_CODE': 0x0200, '_CODE_1': 0x4000}
        cur_area = '_CODE'
        scope = 0
        local_labels = {}  # (scope, '1$') -> pc
        parsed_items = []

        for line_no, text in lines:
            rest = text
            while True:
                m = re.match(r'^([A-Za-z0-9_$]+)::?(.*)$', rest)
                if not m:
                    break
                label, rest = m.group(1), m.group(2).strip()
                pc = area_pc[cur_area]
                if label.endswith('$'):
                    key = (scope, label)
                    if key in local_labels:
                        raise ValueError(f'duplicate local label {label} at line {line_no}')
                    local_labels[key] = pc
                else:
                    if label in self.symbols:
                        raise ValueError(f'duplicate global label {label} at line {line_no}')
                    self.symbols[label] = pc
                    scope += 1
            if not rest:
                continue
            if rest.startswith('.module') or rest.startswith('.globl'):
                continue
            if rest.startswith('.area'):
                cur_area = rest.split()[1]
                if cur_area not in area_pc:
                    raise ValueError(f'unsupported area {cur_area} at line {line_no}')
                continue
            if rest.startswith('.db') or rest.startswith('.dw'):
                kind = rest[:3]
                vals = _split_args(rest[3:].strip())
                pc = area_pc[cur_area]
                parsed_items.append(('data', line_no, pc, kind, vals, scope))
                area_pc[cur_area] += len(vals) * (1 if kind == '.db' else 2)
                continue

            parts = rest.split(None, 1)
            op = parts[0].lower()
            args = _split_args(parts[1]) if len(parts) > 1 else []
            size = _instr_size(op, args)
            pc = area_pc[cur_area]
            next_pc = pc + size
            parsed_items.append(('code', line_no, pc, op, args, next_pc, scope))
            area_pc[cur_area] = next_pc

        # Pass 2: materialize ROM bytes and pre-resolve branch targets and immediates.
        def resolve_target(target, item_scope, line_no):
            if target.endswith('$'):
                key = (item_scope, target)
                if key not in local_labels:
                    raise ValueError(f'undefined local label {target} at line {line_no}')
                return local_labels[key]
            return _eval_expr(target, self.symbols)

        for item in parsed_items:
            if item[0] == 'data':
                _, line_no, pc, kind, vals, _ = item
                for val_expr in vals:
                    v = _eval_expr(val_expr, self.symbols)
                    if kind == '.db':
                        self.rom[pc] = v & 0xFF
                        self.rom_valid[pc] = 1
                        pc += 1
                    else:
                        self.rom[pc] = v & 0xFF
                        self.rom[pc + 1] = (v >> 8) & 0xFF
                        self.rom_valid[pc] = 1
                        self.rom_valid[pc + 1] = 1
                        pc += 2
            else:
                _, line_no, pc, op, args, next_pc, item_scope = item
                resolved_args = list(args)
                if op in ('jr', 'jp', 'call'):
                    target_idx = 1 if len(args) == 2 else 0
                    target_pc = resolve_target(args[target_idx], item_scope, line_no)
                    if op == 'jr':
                        offset = target_pc - next_pc
                        self.jr_checks.append((line_no, pc, next_pc, args[target_idx], offset))
                        if not -128 <= offset <= 127:
                            raise ValueError(
                                f'jr target {args[target_idx]} out of range at line {line_no}: offset={offset}'
                            )
                    resolved_args[target_idx] = target_pc
                elif op == 'ldh':
                    for idx, arg in enumerate(args):
                        if arg.startswith('(') and arg.endswith(')'):
                            resolved_args[idx] = ('io', _eval_expr(arg[1:-1], self.symbols) & 0xFF)
                elif op == 'ld':
                    dst, src = args
                    if dst in REGS16 and src.startswith('#'):
                        resolved_args[1] = ('imm16', _eval_expr(src, self.symbols) & 0xFFFF)
                    elif src.startswith('#'):
                        resolved_args[1] = ('imm8', _eval_expr(src, self.symbols) & 0xFF)
                    elif dst.startswith('(') and dst not in ('(hl)', '(hl+)', '(hl-)', '(de)'):
                        resolved_args[0] = ('mem', _eval_expr(dst[1:-1], self.symbols) & 0xFFFF)
                    elif src.startswith('(') and src not in ('(hl)', '(hl+)', '(hl-)', '(de)'):
                        resolved_args[1] = ('mem', _eval_expr(src[1:-1], self.symbols) & 0xFFFF)
                elif op in ('add', 'adc', 'sub', 'sbc', 'and', 'or', 'xor', 'cp') and args[-1].startswith('#'):
                    resolved_args[-1] = ('imm8', _eval_expr(args[-1], self.symbols) & 0xFF)
                elif op in ('bit', 'res'):
                    resolved_args[0] = int(args[0])
                self.instructions[pc] = (op, tuple(resolved_args), next_pc, line_no)


class SM83Runner:
    """Exact behavioral SM83 runner for compiled music.s programs."""

    SENTINEL_RET = 0xFFFF

    def __init__(self, program):
        self.prog = program
        self.regs = {r: 0 for r in REGS8}
        self.flag_z = 0
        self.flag_n = 0
        self.flag_h = 0
        self.flag_c = 0
        self.sp = 0xDFFE
        self.ram = bytearray(0x2000)  # 0xC000..0xDFFF
        # Poison music state RAM before _music_init to verify full initialization.
        for addr in range(0xCC00, 0xCC80):
            self.ram[addr - 0xC000] = 0xAA
        self.io = bytearray(0x80)     # 0xFF00..0xFF7F
        self.io_writes = []           # [(reg_offset, val)] for current call
        self.wave_ram_writes_with_dac_on = 0

    @property
    def hour(self):
        return self.ram[0]

    @hour.setter
    def hour(self, val):
        self.ram[0] = val & 0xFF

    @property
    def hour_step(self):
        v = self.ram[1]
        return v - 256 if v >= 128 else v

    @hour_step.setter
    def hour_step(self, val):
        self.ram[1] = val & 0xFF

    def read8(self, addr):
        addr &= 0xFFFF
        if addr < 0x8000:
            if not self.prog.rom_valid[addr]:
                raise AssertionError(f'read from uninitialized ROM address 0x{addr:04X}')
            return self.prog.rom[addr]
        if 0xC000 <= addr < 0xE000:
            return self.ram[addr - 0xC000]
        if 0xFF00 <= addr < 0xFF80:
            return self.io[addr - 0xFF00]
        raise AssertionError(f'out-of-bounds read8 at 0x{addr:04X}')

    def write8(self, addr, val):
        addr &= 0xFFFF
        val &= 0xFF
        if 0xCC00 <= addr < 0xCC80 or 0xDF00 <= addr < 0xE000:
            self.ram[addr - 0xC000] = val
            return
        if 0xFF10 <= addr <= 0xFF3F:
            offset = addr - 0xFF00
            if 0x30 <= offset <= 0x3F and (self.io[0x1A] & 0x80):
                self.wave_ram_writes_with_dac_on += 1
            self.io[offset] = val
            self.io_writes.append((offset, val))
            return
        raise AssertionError(f'unexpected write8 to 0x{addr:04X} = 0x{val:02X}')

    def get16(self, pair):
        if pair == 'af':
            f = (self.flag_z << 7) | (self.flag_n << 6) | (self.flag_h << 5) | (self.flag_c << 4)
            return (self.regs['a'] << 8) | f
        return (self.regs[pair[0]] << 8) | self.regs[pair[1]]

    def set16(self, pair, val):
        val &= 0xFFFF
        if pair == 'af':
            self.regs['a'] = (val >> 8) & 0xFF
            self.flag_z = (val >> 7) & 1
            self.flag_n = (val >> 6) & 1
            self.flag_h = (val >> 5) & 1
            self.flag_c = (val >> 4) & 1
        else:
            self.regs[pair[0]] = (val >> 8) & 0xFF
            self.regs[pair[1]] = val & 0xFF

    def push16(self, val):
        self.sp = (self.sp - 1) & 0xFFFF
        self.write8(self.sp, (val >> 8) & 0xFF)
        self.sp = (self.sp - 1) & 0xFFFF
        self.write8(self.sp, val & 0xFF)

    def pop16(self):
        lo = self.read8(self.sp)
        self.sp = (self.sp + 1) & 0xFFFF
        hi = self.read8(self.sp)
        self.sp = (self.sp + 1) & 0xFFFF
        return (hi << 8) | lo

    def _cond(self, cc):
        if cc == 'z':
            return self.flag_z == 1
        if cc == 'nz':
            return self.flag_z == 0
        if cc == 'c':
            return self.flag_c == 1
        if cc == 'nc':
            return self.flag_c == 0
        raise ValueError(f'unknown condition {cc}')

    def _read_operand(self, opnd):
        if isinstance(opnd, tuple):
            kind, val = opnd
            if kind == 'imm8':
                return val
            if kind == 'mem':
                return self.read8(val)
            raise ValueError(f'unexpected operand {opnd}')
        if opnd in REGS8:
            return self.regs[opnd]
        if opnd == '(hl)':
            return self.read8(self.get16('hl'))
        if opnd == '(hl+)':
            hl = self.get16('hl')
            self.set16('hl', hl + 1)
            return self.read8(hl)
        if opnd == '(de)':
            return self.read8(self.get16('de'))
        raise ValueError(f'unsupported read operand {opnd}')

    def _write_operand(self, opnd, val):
        val &= 0xFF
        if isinstance(opnd, tuple):
            kind, addr = opnd
            if kind == 'mem':
                self.write8(addr, val)
                return
            raise ValueError(f'unexpected write operand {opnd}')
        if opnd in REGS8:
            self.regs[opnd] = val
            return
        if opnd == '(hl)':
            self.write8(self.get16('hl'), val)
            return
        if opnd == '(hl+)':
            hl = self.get16('hl')
            self.write8(hl, val)
            self.set16('hl', hl + 1)
            return
        if opnd == '(hl-)':
            hl = self.get16('hl')
            self.write8(hl, val)
            self.set16('hl', hl - 1)
            return
        if opnd == '(de)':
            self.write8(self.get16('de'), val)
            return
        raise ValueError(f'unsupported write operand {opnd}')

    def call(self, symbol, max_steps=5000):
        self.io_writes = []
        start_sp = self.sp
        self.push16(self.SENTINEL_RET)
        pc = self.prog.symbols[symbol]
        steps = 0
        while pc != self.SENTINEL_RET:
            steps += 1
            if steps > max_steps:
                raise AssertionError(f'{symbol} exceeded {max_steps} instructions at pc=0x{pc:04X}')
            op, args, next_pc, _ = self.prog.instructions[pc]
            pc = next_pc

            if op == 'ld':
                dst, src = args
                if dst in REGS16:
                    self.set16(dst, src[1])
                else:
                    self._write_operand(dst, self._read_operand(src))
            elif op == 'ldh':
                dst, src = args
                if isinstance(dst, tuple) and dst[0] == 'io':
                    self.write8(0xFF00 + dst[1], self.regs['a'])
                elif isinstance(src, tuple) and src[0] == 'io':
                    self.regs['a'] = self.read8(0xFF00 + src[1])
                else:
                    raise ValueError(f'unsupported ldh {args}')
            elif op == 'add':
                if args[0] == 'hl':
                    hl = self.get16('hl')
                    rhs = self.get16(args[1])
                    res = hl + rhs
                    self.set16('hl', res)
                    self.flag_n = 0
                    self.flag_h = int(((hl & 0x0FFF) + (rhs & 0x0FFF)) > 0x0FFF)
                    self.flag_c = int(res > 0xFFFF)
                else:
                    a = self.regs['a']
                    v = self._read_operand(args[1])
                    res = a + v
                    self.regs['a'] = res & 0xFF
                    self.flag_z = int(self.regs['a'] == 0)
                    self.flag_n = 0
                    self.flag_h = int(((a & 0xF) + (v & 0xF)) > 0xF)
                    self.flag_c = int(res > 0xFF)
            elif op == 'adc':
                a = self.regs['a']
                v = self._read_operand(args[1])
                c = self.flag_c
                res = a + v + c
                self.regs['a'] = res & 0xFF
                self.flag_z = int(self.regs['a'] == 0)
                self.flag_n = 0
                self.flag_h = int(((a & 0xF) + (v & 0xF) + c) > 0xF)
                self.flag_c = int(res > 0xFF)
            elif op == 'sub':
                a = self.regs['a']
                v = self._read_operand(args[1])
                res = a - v
                self.regs['a'] = res & 0xFF
                self.flag_z = int(self.regs['a'] == 0)
                self.flag_n = 1
                self.flag_h = int((a & 0xF) < (v & 0xF))
                self.flag_c = int(res < 0)
            elif op == 'sbc':
                a = self.regs['a']
                v = self._read_operand(args[1])
                c = self.flag_c
                res = a - v - c
                self.regs['a'] = res & 0xFF
                self.flag_z = int(self.regs['a'] == 0)
                self.flag_n = 1
                self.flag_h = int((a & 0xF) < (v & 0xF) + c)
                self.flag_c = int(res < 0)
            elif op == 'cp':
                a = self.regs['a']
                v = self._read_operand(args[1])
                res = a - v
                self.flag_z = int((res & 0xFF) == 0)
                self.flag_n = 1
                self.flag_h = int((a & 0xF) < (v & 0xF))
                self.flag_c = int(res < 0)
            elif op == 'and':
                self.regs['a'] &= self._read_operand(args[1])
                self.flag_z = int(self.regs['a'] == 0)
                self.flag_n = 0
                self.flag_h = 1
                self.flag_c = 0
            elif op == 'or':
                self.regs['a'] |= self._read_operand(args[1])
                self.flag_z = int(self.regs['a'] == 0)
                self.flag_n = 0
                self.flag_h = 0
                self.flag_c = 0
            elif op == 'xor':
                self.regs['a'] ^= self._read_operand(args[1])
                self.flag_z = int(self.regs['a'] == 0)
                self.flag_n = 0
                self.flag_h = 0
                self.flag_c = 0
            elif op == 'cpl':
                self.regs['a'] = (~self.regs['a']) & 0xFF
                self.flag_n = 1
                self.flag_h = 1
            elif op == 'inc':
                target = args[0]
                if target in REGS16:
                    self.set16(target, self.get16(target) + 1)
                else:
                    v = self._read_operand(target)
                    res = (v + 1) & 0xFF
                    self._write_operand(target, res)
                    self.flag_z = int(res == 0)
                    self.flag_n = 0
                    self.flag_h = int((v & 0xF) == 0xF)
            elif op == 'dec':
                target = args[0]
                if target in REGS16:
                    self.set16(target, self.get16(target) - 1)
                else:
                    v = self._read_operand(target)
                    res = (v - 1) & 0xFF
                    self._write_operand(target, res)
                    self.flag_z = int(res == 0)
                    self.flag_n = 1
                    self.flag_h = int((v & 0xF) == 0)
            elif op == 'bit':
                bit_no, target = args
                v = self._read_operand(target)
                self.flag_z = int(((v >> bit_no) & 1) == 0)
                self.flag_n = 0
                self.flag_h = 1
            elif op == 'res':
                bit_no, target = args
                v = self._read_operand(target)
                self._write_operand(target, v & ~(1 << bit_no))
            elif op == 'rlca':
                a = self.regs['a']
                bit7 = (a >> 7) & 1
                self.regs['a'] = ((a << 1) | bit7) & 0xFF
                self.flag_z = 0
                self.flag_n = 0
                self.flag_h = 0
                self.flag_c = bit7
            elif op == 'rrca':
                a = self.regs['a']
                bit0 = a & 1
                self.regs['a'] = (a >> 1) | (bit0 << 7)
                self.flag_z = 0
                self.flag_n = 0
                self.flag_h = 0
                self.flag_c = bit0
            elif op == 'rr':
                v = self._read_operand(args[0])
                bit0 = v & 1
                res = (v >> 1) | (self.flag_c << 7)
                self._write_operand(args[0], res)
                self.flag_z = int(res == 0)
                self.flag_n = 0
                self.flag_h = 0
                self.flag_c = bit0
            elif op == 'sla':
                v = self._read_operand(args[0])
                bit7 = (v >> 7) & 1
                res = (v << 1) & 0xFF
                self._write_operand(args[0], res)
                self.flag_z = int(res == 0)
                self.flag_n = 0
                self.flag_h = 0
                self.flag_c = bit7
            elif op == 'srl':
                v = self._read_operand(args[0])
                bit0 = v & 1
                res = v >> 1
                self._write_operand(args[0], res)
                self.flag_z = int(res == 0)
                self.flag_n = 0
                self.flag_h = 0
                self.flag_c = bit0
            elif op == 'swap':
                v = self._read_operand(args[0])
                res = ((v & 0x0F) << 4) | (v >> 4)
                self._write_operand(args[0], res)
                self.flag_z = int(res == 0)
                self.flag_n = 0
                self.flag_h = 0
                self.flag_c = 0
            elif op == 'push':
                self.push16(self.get16(args[0]))
            elif op == 'pop':
                self.set16(args[0], self.pop16())
            elif op == 'call':
                self.push16(pc)
                pc = args[0]
            elif op == 'ret':
                if not args or self._cond(args[0]):
                    pc = self.pop16()
            elif op in ('jp', 'jr'):
                if len(args) == 1 or self._cond(args[0]):
                    pc = args[-1]
            else:
                raise ValueError(f'unhandled instruction {op} {args}')

        if self.sp != start_sp:
            raise AssertionError(f'stack imbalance in {symbol}: sp=0x{self.sp:04X} != 0x{start_sp:04X}')
        return list(self.io_writes)

    def init(self):
        return self.call('_music_init')

    def tick(self):
        return self.call('_music_tick')


def _compile_and_load(song):
    engine = (MUSIC_DIR / 'engine.s').read_text(encoding='utf-8')
    prog = AssembledProgram(song.source(engine))
    runner = SM83Runner(prog)
    runner.hour = 0
    runner.hour_step = 1
    runner.init()
    return runner


class TestEngineAssemblyAndBehavior(unittest.TestCase):
    def test_jr_branch_ranges_and_assembly_integrity(self):
        engine = (MUSIC_DIR / 'engine.s').read_text(encoding='utf-8')
        for filename in ('skyfire.py', 'example.py'):
            with self.subTest(song=filename):
                song = runpy.run_path(str(MUSIC_DIR / 'songs' / filename))['song']
                prog = AssembledProgram(song.source(engine))
                self.assertGreater(len(prog.jr_checks), 30)
                for line_no, _, _, target, offset in prog.jr_checks:
                    self.assertTrue(
                        -128 <= offset <= 127,
                        msg=f'{filename} line {line_no} jr {target} out of range: {offset}',
                    )

    def test_drum_rest_silences_ch4_instead_of_triggering_drum_1(self):
        song = Song('drumrest', half=1, bars=1, speed=(2, 2))
        song.filter_waves()
        song.wave('bass', 0, 0, 0, [(1, 0)])
        song.pulse('lead', 0xC4, [(HALF, 0)])
        # Distinct NR42/NR43 signatures for each drum; 'w' is multi-step and outlasts 1 step.
        song.drum('k', [(0xF1, 0x43, 1)])
        song.drum('s', [(0xE2, 0x31, 1), (0xA1, 0x32, 2)])
        song.drum('w', [(0xB3, 0x63, 4), (0x84, 0x64, 4)])

        lead_bar = song.tune('@lead -.16')
        wave_bar = song.tune('@bass E2.16', wave=True)
        # Step 0: k, 1: hold, 2: w (multi-step), 3: rest (-), 4: s, 5: hold (2nd hit), 6: rest (-), 7: hold (stays silent)
        beat_bar = song.beat('k.w-s.-.--------')
        song.part(0, [lead_bar], [lead_bar], [wave_bar], [beat_bar])
        song.part(1, [lead_bar], [lead_bar], [wave_bar], [beat_bar])

        r = _compile_and_load(song)
        # Tick 1 runs new_bar; tick 2 starts row 0.
        r.tick()

        # Row 0 (step 'k'): triggers drum 1 -> NR42=0xF1, NR43=0x43, NR44=0x80
        w0 = r.tick()
        self.assertIn((0x21, 0xF1), w0)
        self.assertIn((0x22, 0x43), w0)
        self.assertIn((0x23, 0x80), w0)
        self.assertEqual(r.io[0x1C], 0x20)  # CH3 wave playing at full volume
        r.tick()  # second frame of row 0

        # Row 1 (step '.'): holds without retriggering or silencing CH4
        w1a = r.tick()
        self.assertFalse(any(reg in (0x21, 0x22, 0x23) for reg, _ in w1a))
        r.tick()

        # Row 2 (step 'w'): triggers drum 3 (multi-step), timer at 0xCC38 becomes 4
        w2a = r.tick()
        self.assertIn((0x21, 0xB3), w2a)
        self.assertIn((0x22, 0x63), w2a)
        self.assertIn((0x23, 0x80), w2a)
        self.assertEqual(r.read8(0xCC38), 4)
        r.tick()
        self.assertEqual(r.read8(0xCC38), 3)

        # Row 3 (step '-'): MUST silence CH4 via off:, NOT trigger drum 'k' and NOT mute CH3!
        w3a = r.tick()
        self.assertEqual(r.read8(0xCC38), 0, 'active multi-step drum timer must be cleared on rest')
        self.assertIn((0x21, 0x08), w3a)
        self.assertIn((0x23, 0x80), w3a)
        self.assertNotIn((0x21, 0xF1), w3a, 'drum rest must not trigger drum #1 (k)')
        self.assertNotIn((0x22, 0x43), w3a, 'drum rest must not trigger drum #1 (k)')
        self.assertNotIn((0x1C, 0x00), w3a, 'CH4 off must not mute CH3 wave channel')
        self.assertEqual(r.io[0x1C], 0x20, 'CH3 wave volume must remain untouched')
        # Second frame of row 3: aborted 'w' must NOT emit any noise writes
        w3b = r.tick()
        self.assertFalse(any(reg in (0x21, 0x22, 0x23) for reg, _ in w3b))

        # Row 4 (step 's'): triggers drum 2 -> NR42=0xE2, NR43=0x31
        w4a = r.tick()
        self.assertIn((0x21, 0xE2), w4a)
        self.assertIn((0x22, 0x31), w4a)
        # Second frame of row 4: drum 's' advances to its second hit (0xA1, 0x32)
        w4b = r.tick()
        self.assertIn((0x21, 0xA1), w4b)
        self.assertIn((0x22, 0x32), w4b)

        # Row 5 (step '.'): holds
        r.tick()
        r.tick()

        # Row 6 (step '-'): silences CH4 again without triggering 'k'
        w6a = r.tick()
        self.assertEqual(r.read8(0xCC38), 0)
        self.assertIn((0x21, 0x08), w6a)
        self.assertIn((0x23, 0x80), w6a)
        self.assertNotIn((0x21, 0xF1), w6a)
        r.tick()

        # Row 7 (step '.'): remains silent
        w7a = r.tick()
        self.assertFalse(any(reg in (0x21, 0x22, 0x23) for reg, _ in w7a))

    def test_drum_indices_1_to_N_map_to_drums_0_to_N_minus_1(self):
        song = Song('alldrums', half=1, bars=1, speed=(2, 2))
        song.filter_waves()
        song.wave('bass', 0, 0, 0, [(1, 0)])
        song.pulse('lead', 0xC4, [(HALF, 0)], pan='L')
        signs = list('abcdefghijk')  # 11 drums -> indices 1..11
        pans = ['LR', 'L', 'R']
        expected = []
        for idx, sign in enumerate(signs):
            vol = 0x51 + (idx << 4 if idx < 10 else 0xA0)
            reg = 0x10 + idx * 5
            pan = pans[idx % 3]
            song.drum(sign, [(vol, reg, 1)], pan=pan)
            expected.append((vol, reg, {'LR': 0x88, 'L': 0x80, 'R': 0x08}[pan]))

        lead_bar = song.tune('@lead C5.16')
        rest_bar = song.tune('@lead -.16')
        wave_bar = song.tune('@bass -.16', wave=True)
        beat_bar = song.beat(''.join(signs) + '-----')
        song.part(0, [lead_bar], [rest_bar], [wave_bar], [beat_bar])
        song.part(1, [lead_bar], [rest_bar], [wave_bar], [beat_bar])

        r = _compile_and_load(song)
        r.tick()  # new_bar

        for idx, (vol, reg, expected_ch4_pan) in enumerate(expected):
            writes = r.tick()
            self.assertIn((0x21, vol), writes, f'drum index {idx + 1} wrong NR42')
            self.assertIn((0x22, reg), writes, f'drum index {idx + 1} wrong NR43')
            self.assertIn((0x23, 0x80), writes, f'drum index {idx + 1} missing trigger')
            self.assertEqual(r.io[0x25] & 0x88, expected_ch4_pan, f'drum index {idx + 1} wrong CH4 pan')
            self.assertEqual(r.io[0x25] & 0x11, 0x10, 'CH1 left pan must remain preserved')
            r.tick()

        # Remaining 5 steps are '-' rests: all silence CH4, none trigger drum 1 ('a').
        for step in range(5):
            writes = r.tick()
            self.assertEqual(r.read8(0xCC38), 0, f'rest step {step} timer not cleared')
            self.assertIn((0x21, 0x08), writes)
            self.assertIn((0x23, 0x80), writes)
            self.assertNotIn((0x21, expected[0][0]), writes)
            r.tick()

    def test_skyfire_predrop_silence_roll4_and_roll5(self):
        song = runpy.run_path(str(MUSIC_DIR / 'songs' / 'skyfire.py'))['song']
        # Unused drum 'u' was removed; all 11 remaining drums are actively used.
        self.assertNotIn('u', song.drums)
        self.assertEqual(len(song.drums), 11)

        r = _compile_and_load(song)

        def run_part_bar3(hour_val, step_val, expected_part):
            # Advance to a bar boundary where G_PART becomes expected_part and G_BAR becomes 3.
            r.hour = hour_val
            r.hour_step = step_val
            # Run frames until G_PART == expected_part and G_BAR == 3 and G_ROW == 0 (just entered).
            found = False
            for _ in range(1200):
                writes = r.tick()
                if (
                    r.read8(0xCC43) == expected_part
                    and r.read8(0xCC42) == 3
                    and r.read8(0xCC41) == 0
                    and r.read8(0xCC40) == 7
                ):
                    found = True
                    break
            self.assertTrue(found, f'failed to reach part {expected_part} bar 3')
            # Collect writes for all 16 steps of bar 3 (each step is 7 frames in skyfire).
            step_writes = [[writes]]
            for _ in range(6):
                step_writes[0].append(r.tick())
            for _ in range(15):
                frames = [r.tick() for _ in range(7)]
                step_writes.append(frames)
            return step_writes

        # Part 1 (sunset build), bar 3: roll4 = '333333334444----'
        # With half=6, part 1 starts around hour=45, hour_step=1.
        roll4_steps = run_part_bar3(45, 1, expected_part=1)
        for s in range(8):
            self.assertIn((0x21, 0xB1), roll4_steps[s][0], f'roll4 step {s} should hit drum 3')
            self.assertIn((0x22, 0x42), roll4_steps[s][0])
        for s in range(8, 12):
            self.assertIn((0x21, 0xD1), roll4_steps[s][0], f'roll4 step {s} should hit drum 4')
            self.assertIn((0x22, 0x33), roll4_steps[s][0])
        for s in range(12, 16):
            self.assertIn((0x21, 0x08), roll4_steps[s][0], f'roll4 step {s} must silence CH4')
            self.assertIn((0x23, 0x80), roll4_steps[s][0], f'roll4 step {s} must silence CH4')
            for frame_writes in roll4_steps[s]:
                self.assertNotIn((0x21, 0xF1), frame_writes, f'roll4 step {s} must not trigger kick k')
                self.assertNotIn((0x22, 0x43), frame_writes, f'roll4 step {s} must not trigger kick k')

        # Part 8 (sunrise build), bar 3: roll5 = '333333334444--s4'
        # On the way back (hour_step=-1), c = 255 - hour; part 8 is offset 2 into half 2 (~c=90 => hour=165).
        roll5_steps = run_part_bar3(165, -1, expected_part=8)
        for s in (12, 13):
            self.assertIn((0x21, 0x08), roll5_steps[s][0], f'roll5 step {s} must silence CH4')
            self.assertIn((0x23, 0x80), roll5_steps[s][0])
            for frame_writes in roll5_steps[s]:
                self.assertNotIn((0x21, 0xF1), frame_writes, f'roll5 step {s} must not trigger kick k')
        self.assertIn((0x21, 0xF1), roll5_steps[14][0], 'roll5 step 14 must trigger snare s')
        self.assertIn((0x22, 0x31), roll5_steps[14][0], 'roll5 step 14 must trigger snare s (NR43=0x31)')
        self.assertIn((0x21, 0xD1), roll5_steps[15][0], 'roll5 step 15 must trigger drum 4')
        self.assertIn((0x22, 0x33), roll5_steps[15][0])

    def test_off_isolates_all_four_voices(self):
        song = Song('isolate', half=1, bars=1, speed=(2, 2))
        song.filter_waves()
        song.wave('bass', 0, 0, 0, [(1, 0)])
        song.pulse('p1', 0xE2, [(HALF, 0)])
        song.pulse('p2', 0xD2, [(QUARTER, 0)])
        song.drum('k', [(0xF1, 0x43, 8)])

        # All 4 play on step 0, then mute CH1 (step 1), CH2 (step 2), CH3 (step 3), CH4 (step 4).
        v0 = song.tune('@p1 C5.1 -.15')
        v1 = song.tune('@p2 E5.2 -.14')
        v2 = song.tune('@bass C2.3 -.13', wave=True)
        v3 = song.beat('k...-...........')
        song.part(0, [v0], [v1], [v2], [v3])
        song.part(1, [v0], [v1], [v2], [v3])

        r = _compile_and_load(song)
        r.tick()  # new_bar

        # Step 0: all 4 channels active
        r.tick()
        self.assertNotEqual(r.read8(0xCC06), 0)
        self.assertNotEqual(r.read8(0xCC16), 0)
        self.assertNotEqual(r.read8(0xCC26), 0)
        self.assertNotEqual(r.read8(0xCC38), 0)
        r.tick()

        # Step 1: only CH1 silenced
        w1 = r.tick()
        self.assertIn((0x12, 0x08), w1)
        self.assertIn((0x14, 0x80), w1)
        self.assertEqual(r.read8(0xCC06), 0)
        self.assertNotEqual(r.read8(0xCC16), 0)
        self.assertNotEqual(r.read8(0xCC26), 0)
        self.assertNotEqual(r.read8(0xCC38), 0)
        r.tick()

        # Step 2: only CH2 silenced
        w2 = r.tick()
        self.assertIn((0x17, 0x08), w2)
        self.assertIn((0x19, 0x80), w2)
        self.assertEqual(r.read8(0xCC16), 0)
        self.assertNotEqual(r.read8(0xCC26), 0)
        self.assertNotEqual(r.read8(0xCC38), 0)
        r.tick()

        # Step 3: only CH3 silenced
        w3 = r.tick()
        self.assertIn((0x1C, 0x00), w3)
        self.assertEqual(r.read8(0xCC26), 0)
        self.assertNotEqual(r.read8(0xCC38), 0)
        r.tick()

        # Step 4: only CH4 silenced
        w4 = r.tick()
        self.assertIn((0x21, 0x08), w4)
        self.assertIn((0x23, 0x80), w4)
        self.assertEqual(r.read8(0xCC38), 0)

    def test_gate_clamp_prevents_underflow_and_preserves_normal_gate(self):
        song = Song('gateclamp', half=1, bars=1, speed=(7, 7))
        song.filter_waves()
        song.wave('wgate', 0, 0, 0, [(1, 0)], gate=10)
        song.pulse('pnorm', 0xE7, [(HALF, 0)], release=0x52, gate=4)
        song.pulse('peq', 0xE7, [(HALF, 0)], release=0x41, gate=7)
        song.pulse('pover', 0xE7, [(HALF, 0)], release=0x31, gate=10)
        song.pulse('pzero', 0xE7, [(HALF, 0)], release=0x21, gate=0)
        song.drum('k', [(0xF1, 0x43, 1)])

        # Step 0..1: pnorm (len=2 => 14-4=10 frames before release)
        # Step 2: peq (len=1 => 7-7=0 -> clamped to 1, immediate release on frame 0)
        # Step 3: pover (len=1 => 7-10=-3 -> clamped to 1, immediate release on frame 0)
        # Step 4..5: pzero (gate=0 -> never releases)
        v0 = song.tune('@pnorm C5.2 @peq D5.1 @pover E5.1 @pzero F5.2 -.10')
        v1 = song.tune('@pzero -.16')
        v2 = song.tune('@wgate C2.1 -.15', wave=True)
        v3 = song.beat('----------------')
        song.part(0, [v0], [v1], [v2], [v3])
        song.part(1, [v0], [v1], [v2], [v3])

        r = _compile_and_load(song)
        r.tick()  # new_bar

        # Steps 0..1 (14 frames): pnorm starts with 0xE7 on frame 0, switches to release 0x52 on frame 9 (10th decrement)
        # Also wave channel has gate=10 on len=1 (7 frames) -> clamped to 1, mutes on frame 0 via off:
        frames_01 = [r.tick() for _ in range(14)]
        self.assertIn((0x1C, 0x00), frames_01[0], 'wave gate >= length*7 must clamp to 1 and mute on frame 0')
        self.assertEqual(r.read8(0xCC26), 0)
        self.assertIn((0x12, 0xE7), frames_01[0])
        release_frames = [i for i, w in enumerate(frames_01) if (0x12, 0x52) in w]
        self.assertEqual(release_frames, [9])

        # Step 2 (7 frames): peq (gate=7 on len=1) must clamp to 1 and release on frame 0 (NOT disable gate!)
        frames_2 = [r.tick() for _ in range(7)]
        self.assertIn((0x12, 0x41), frames_2[0])

        # Step 3 (7 frames): pover (gate=10 on len=1) must clamp to 1 and release on frame 0 (NOT wrap to 253!)
        frames_3 = [r.tick() for _ in range(7)]
        self.assertIn((0x12, 0x31), frames_3[0])

        # Steps 4..5 (14 frames): pzero (gate=0) never writes release 0x21
        frames_45 = [r.tick() for _ in range(14)]
        self.assertFalse(any((0x12, 0x21) in w for w in frames_45))

    def test_wave_clock_no_256_frame_wrap_and_no_redundant_retriggers(self):
        # 1) Single-wave (speed=0) held across 300+ frames must only upload wave RAM once.
        song1 = Song('singlewave', half=1, bars=4, speed=(7, 7))
        song1.filter_waves()
        song1.wave('drone', 3, 3, 0, [(1, 0)])
        song1.pulse('p', 0xC4, [(HALF, 0)])
        song1.drum('k', [(0xF1, 0x43, 1)])
        rest = song1.tune('@p -.16')
        hold = song1.tune('=.16', wave=True)
        start = song1.tune('@drone C2.16', wave=True)
        beat = song1.beat('----------------')
        song1.part(0, [rest] * 4, [rest] * 4, [start, hold, hold, hold], [beat] * 4)
        song1.part(1, [rest] * 4, [rest] * 4, [hold] * 4, [beat] * 4)

        r1 = _compile_and_load(song1)
        r1.tick()  # new_bar
        wave_loads = []
        for frame in range(320):
            w = r1.tick()
            if (0x1A, 0x00) in w:
                wave_loads.append(frame)
        self.assertEqual(wave_loads, [0], 'speed=0 wave must load once and never wrap at frame 256')
        self.assertEqual(r1.wave_ram_writes_with_dac_on, 0)

        # 2) Non-looping wave sweep (first=0, last=3, speed=2) loads waves 0,1,2,3 on frames 0,2,4,6 then stops!
        song2 = Song('sweepwave', half=1, bars=1, speed=(7, 7))
        song2.filter_waves()
        song2.wave('sweep', 0, 3, 2, [(1, 0)])
        song2.wave('loopw', 0, 2, 2 | 128, [(1, 0)])
        song2.pulse('p', 0xC4, [(HALF, 0)])
        song2.drum('k', [(0xF1, 0x43, 1)])
        rest2 = song2.tune('@p -.16')
        beat2 = song2.beat('----------------')
        song2.part(0, [rest2], [rest2], [song2.tune('@sweep C2.16', wave=True)], [beat2])
        song2.part(1, [rest2], [rest2], [song2.tune('@loopw C2.16', wave=True)], [beat2])

        r2 = _compile_and_load(song2)
        r2.tick()  # new_bar
        loaded_frames = []
        retriggers = []
        for frame in range(30):
            w = r2.tick()
            if (0x1A, 0x00) in w:
                loaded_frames.append(frame)
            if any(reg == 0x1E and (val & 0x80) for reg, val in w):
                retriggers.append(frame)
        self.assertEqual(loaded_frames, [0, 2, 4, 6])
        self.assertEqual(retriggers, [0, 2, 4, 6])
        self.assertEqual(r2.read8(0xCC2E), 0, 'wave clock must stop at 0 after reaching last wave')
        self.assertEqual(r2.wave_ram_writes_with_dac_on, 0)

        # 3) Looping wave sweep (part 1: first=0, last=2, speed=2|128) keeps cycling every 2 frames.
        r2.hour = 200
        r2.hour_step = -1
        # Advance to start of part 1 bar 0 row 0.
        for _ in range(120):
            w = r2.tick()
            if r2.read8(0xCC43) == 1 and r2.read8(0xCC41) == 0 and r2.read8(0xCC40) == 7:
                loop_loads = [0] if (0x1A, 0x00) in w else []
                break
        else:
            self.fail('failed to reach part 1 bar 0 row 0')
        for frame in range(1, 14):
            w = r2.tick()
            if (0x1A, 0x00) in w:
                loop_loads.append(frame)
        self.assertEqual(loop_loads, [0, 2, 4, 6, 8, 10, 12])
        self.assertEqual(r2.wave_ram_writes_with_dac_on, 0)

    def test_swing_speed_even_odd_and_new_bar_timing(self):
        for speed in ((8, 6), (1, 2)):
            with self.subTest(speed=speed):
                song = Song('swing', half=1, bars=1, speed=speed)
                song.filter_waves()
                song.wave('bass', 0, 0, 0, [(1, 0)])
                song.pulse('p', 0xC4, [(HALF, 0)])
                song.drum('k', [(0xF1, 0x43, 1)])
                bar = song.tune('@p ' + ' '.join(['C5.1'] * 16))
                rest = song.tune('@p -.16')
                wbar = song.tune('@bass -.16', wave=True)
                bbar = song.beat('----------------')
                song.part(0, [bar], [rest], [wbar], [bbar])
                song.part(1, [bar], [rest], [wbar], [bbar])

                r = _compile_and_load(song)
                r.tick()  # frame before row 0 -> new_bar
                row_starts = []
                total_bar_frames = 8 * sum(speed)
                for f in range(total_bar_frames):
                    w = r.tick()
                    if any(reg == 0x14 and (val & 0x80) for reg, val in w):
                        row_starts.append(f)
                expected = []
                cur = 0
                for step in range(16):
                    expected.append(cur)
                    cur += speed[step & 1]
                self.assertEqual(row_starts, expected)
                # Next tick must start bar 0 row 0 again seamlessly
                w_next = r.tick()
                self.assertTrue(any(reg == 0x14 and (val & 0x80) for reg, val in w_next))

    def test_example_full_day_and_skyfire_all_parts_run_cleanly(self):
        # Full 896-frame day of example.py
        ex = runpy.run_path(str(MUSIC_DIR / 'songs' / 'example.py'))['song']
        rex = _compile_and_load(ex)
        clock = 0
        half_day = ex.day // 2
        parts_seen = set()
        for _ in range(ex.day + 16):
            rex.tick()
            parts_seen.add(rex.read8(0xCC43))
            clock += 255
            if clock >= half_day:
                clock -= half_day
                rex.hour = (rex.hour + rex.hour_step) & 0xFF
                if rex.hour == 255:
                    rex.hour_step = -1
                elif rex.hour == 0:
                    rex.hour_step = 1
        self.assertEqual(parts_seen, {0, 1})
        self.assertEqual(rex.wave_ram_writes_with_dac_on, 0)

        # Sample every part (0..11) of skyfire.py (all 4 bars of part transitions, echo, vibrato, slide, waves, drums)
        sky = runpy.run_path(str(MUSIC_DIR / 'songs' / 'skyfire.py'))['song']
        rsky = _compile_and_load(sky)
        sky_parts = set()
        # Step hour across both halves so new_bar visits every part 0..11.
        for step_dir in (1, -1):
            rsky.hour_step = step_dir
            for h in (0, 42, 85, 128, 170, 213) if step_dir == 1 else (255, 213, 170, 128, 85, 42):
                rsky.hour = h
                for _ in range(120):
                    rsky.tick()
                sky_parts.add(rsky.read8(0xCC43))
        self.assertEqual(sky_parts, set(range(12)))
        self.assertEqual(rsky.wave_ram_writes_with_dac_on, 0)


if __name__ == '__main__':
    unittest.main()
