# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# read a packed file back and compare its wiring and lookup tables with the netlist it was made from
import sys, re, json, collections, io, contextlib


def is_fixed_xd_link(d, s):
    """True only for the fixed slice link XD<n> <- F<n> (matching bits.py)."""
    return d.startswith('XD') and d[2:].isdigit() and s == 'F' + d[2:]


def filter_missing_wires(want, got, free):
    """Wanted wires missing from readback, excluding fixed XD<n> <- F<n> links."""
    return {q for q in want - got - free if not is_fixed_xd_link(q[2], q[3])}


def ssram_child_luts(cells):
    """Child LUT4 cell names (<ram>_LUT0..3) emitted by nextpnr alongside RAM16SDP4."""
    skip = set()
    for name, c in cells.items():
        if c['type'] != 'RAM16SDP4':
            continue
        m = re.match(r'X(\d+)Y(\d+)/RAM16SDP4', c['attributes']['NEXTPNR_BEL'])
        if not m:
            continue
        x, y = map(int, m.groups())
        for i in range(4):
            skip.add((y, x, f'{name}_LUT{i}'))
    return skip


def parse_ssram_init(raw):
    """Parse a Gowin RAM16SDP4 INIT_n parameter into a 16-bit integer (matching apycula)."""
    s = str(raw) if raw is not None else '0' * 16
    if not s:
        return 0
    if len(s) > 16:
        s = s[-16:]
    elif len(s) < 16:
        s = (s * (16 // len(s))).rjust(16, '0')
    return int(s, 2)


def lut_init_from_bel(q):
    """Decode a LUT BEL's inverted fuse set into its 16-bit INIT value."""
    return 0xffff & ~sum(1 << b for b in q) if q else 0xffff


def check_luts(cells, bels, skip_ssram_luts=None):
    """Compare LUT1..LUT4 cell INIT parameters against decoded BEL fuses."""
    bad = n = 0
    samples = []
    skip = skip_ssram_luts or set()
    for name, c in cells.items():
        if not re.match(r'LUT\d$', c['type']):
            continue
        m = re.match(r'X(\d+)Y(\d+)/LUT(\d)', c['attributes']['NEXTPNR_BEL'])
        x, y, z = map(int, m.groups())
        if c['type'] == 'LUT4' and (y, x, name) in skip:
            continue
        k = max(int(c['type'][3]), 1)
        ini = int(c['parameters']['INIT'], 2)
        size = max(1 << k, 1)
        full = sum(((ini >> (i % size)) & 1) << i for i in range(16))
        q = bels.get((y, x), {}).get('LUT%d' % z)
        n += 1
        f = lut_init_from_bel(q)
        if f != full:
            bad += 1
            if bad < 4:
                samples.append((name[-40:], c['type'], hex(full), hex(f), q))
    return n, bad, samples


def ce_blocked(attrs, cls_attrvals):
    """True when the slice inverts its clock enable or holds it at 0.
    That is the only switch a slice has for it. An enable that is wired as usual, or always 1, leaves no trace here. The wire itself is checked with the others."""
    return attrs is not None and (attrs.get('CEMUX_CE') == cls_attrvals['INV'] or attrs.get('CEMUX_1') == cls_attrvals['0'])


def check_dffs(cells, bels, cls_attrs_fn, cls_attrvals):
    """Verify DFF* cell kinds, and that no slice blocks the clock enable of its flip-flops."""
    bad = n = 0
    ex = collections.Counter()
    for name, c in cells.items():
        if not c['type'].startswith('DFF'):
            continue
        m = re.match(r'X(\d+)Y(\d+)/DFF(\d)', c['attributes']['NEXTPNR_BEL'])
        x, y, z = map(int, m.groups())
        n += 1
        q = bels.get((y, x), {}).get('DFF%d' % z) or set()
        base = c['type'][:-1] if c['type'].endswith('E') else c['type']
        if base not in q and c['type'] not in q:
            bad += 1
            ex[c['type'], str(sorted(map(str, q)))[:40]] += 1
        elif ce_blocked(cls_attrs_fn(y, x, z // 2), cls_attrvals):
            bad += 1
            ex[c['type'], 'clock enable blocked'] += 1
    return n, bad, ex


def check_ram16sdp4(cells, bels, cls_attrs_fn, cls_attrvals):
    """Verify GW5A RAM16SDP4 INIT_0..3 data LUTs, zeroed LUT4/LUT5, and SSRAM slice attrs.
    Only tried on made-up data: Apicula's 0.36 chip database has no such memory for this chip, so no real file has one yet."""
    bad = n = 0
    samples = []
    for name, c in cells.items():
        if c['type'] != 'RAM16SDP4':
            continue
        m = re.match(r'X(\d+)Y(\d+)/RAM16SDP4', c['attributes']['NEXTPNR_BEL'])
        if not m:
            n += 1
            bad += 1
            samples.append((name[-40:], c['attributes'].get('NEXTPNR_BEL'), 'bad bel'))
            continue
        x, y = map(int, m.groups())
        n += 1
        tile_bels = bels.get((y, x), {})
        params = c.get('parameters', {})
        errs = []
        for i in range(4):
            want_init = parse_ssram_init(params.get(f'INIT_{i}'))
            got_init = lut_init_from_bel(tile_bels.get(f'LUT{i}'))
            if got_init != want_init:
                errs.append(f'LUT{i} {hex(got_init)}!={hex(want_init)}')
        for i in (4, 5):
            got_init = lut_init_from_bel(tile_bels.get(f'LUT{i}'))
            if got_init != 0:
                errs.append(f'LUT{i} {hex(got_init)}!=0x0')
        for s in range(4):
            attrs = cls_attrs_fn(y, x, s)
            if attrs is None or attrs.get('MODE') != cls_attrvals['SSRAM']:
                errs.append(f'CLS{s}.MODE!=SSRAM')
        cls2 = cls_attrs_fn(y, x, 2)
        if cls2 is not None:
            if cls2.get('LSRONMUX') != cls_attrvals['LSRMUX']:
                errs.append('CLS2.LSRONMUX!=LSRMUX')
            if cls2.get('LSR_MUX_LSR') != cls_attrvals['INV']:
                errs.append('CLS2.LSR_MUX_LSR!=INV')
            if cls2.get('CLKMUX_CLK', cls_attrvals['SIG']) != cls_attrvals['SIG']:
                errs.append('CLS2.CLKMUX_CLK!=SIG')
        if errs:
            bad += 1
            if bad < 4:
                samples.append((name[-40:], f'X{x}Y{y}', errs))
    return n, bad, samples


def main():
    sys.path.insert(0, '.')
    sys.path.insert(0, 'APYCULA')
    from io_ import load, db, U
    from apycula import attrids

    tb = load(sys.argv[1])[0]
    M = max(json.load(open(sys.argv[2]))['modules'].values(), key=lambda m: len(m.get('cells', {})))
    want = set()
    for n, v in M['netnames'].items():
        r = v['attributes'].get('ROUTING', '').split(';')
        for p in r[1::3]:
            if p:
                t, d, s = p.split('/')
                x, y = map(int, re.match(r'X(\d+)Y(\d+)', t).groups())
                want.add((y, x, d, s))
    got = set()
    free = set()
    err = collections.Counter()
    bels = {}
    for (r, c), t in tb.items():
        if not any(any(q) for q in t):
            continue
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                b, p, k = U.parse_tile_(db, r, c, t, tb, noiostd=False)
        except Exception as e:
            err[type(e).__name__ + str(e)[:60]] += 1
            continue
        bels[r, c] = b
        for d, s in p.items():
            if db[r, c].pips.get(d, {}).get(s):
                got.add((r, c, d, s))
            else:
                free.add((r, c, d, s))
        for d, s in k.items():
            got.add((r, c, d, s))
    print('wires wanted', len(want), 'read back', len(got), 'both', len(want & got))
    print('decode errors', dict(err.most_common(5)))
    miss = filter_missing_wires(want, got, free)
    extra = got - want

    # the decoder has one name for a set of switches, and the layout sometimes uses another one for the same set. So look at the switches themselves
    def fuses(T, d, s):
        return [q for q in ((T.pips.get(d) or {}).get(s), (T.clock_pips.get(d) or {}).get(s)) if q is not None]

    def bits(q):
        return set().union(*fuses(db[q[0], q[1]], q[2], q[3]))

    need = collections.defaultdict(set)
    cent = [(r, c) for r in range(db.rows) for c in range(db.cols) if any(k.startswith('SPINE') for k in db[r, c].clock_pips)]
    for y, x, d, s in want:
        for yx in [(y, x)] + (cent if d.startswith('SPINE') else []):
            need[yx] |= set().union(*fuses(db[yx], d, s))
    names = set()
    constant = set()
    lost = set()
    for q in miss:
        b = bits(q)
        if not b:
            (constant if fuses(db[q[0], q[1]], q[2], q[3]) and q[3] == 'VCC' else lost).add(q)
        elif all(tb[q[0], q[1]][i][j] for i, j in b):
            names.add(q)
        else:
            lost.add(q)
    strange = {q for q in extra if not bits(q) or not bits(q) <= need[q[0], q[1]]}

    def kinds(z):
        return collections.Counter((re.sub(r'\d+', '#', d), re.sub(r'\d+', '#', s)) for _, _, d, s in z).most_common(12)

    print('wanted, not read back under this name', len(miss), kinds(miss))
    print('   of these: switches set, the decoder has another name', len(names), '| a constant without a switch', len(constant), '| unexplained', len(lost), sorted(lost)[:4])
    print('read back, not wanted under this name', len(extra), kinds(extra))
    print('   of these: switches that a wanted wire needs', len(extra) - len(strange), '| unexplained', len(strange), sorted(strange)[:4])

    # lookup tables
    skip_luts = ssram_child_luts(M['cells'])
    n, bad, samples = check_luts(M['cells'], bels, skip_ssram_luts=skip_luts)
    for sample in samples:
        print(*sample)
    print('lookup tables', n, 'different', bad)

    cls_cache = {}
    slice_info = db.rev_logicinfo('SLICE')

    def cls_attrs(y, x, cls_idx):
        key = (y, x, cls_idx)
        if key not in cls_cache:
            tile = tb.get((y, x))
            if tile is None:
                cls_cache[key] = None
            else:
                table = db.shortval.get(db[y, x].ttyp, {}).get(f'CLS{cls_idx}')
                cls_cache[key] = None if table is None else U.parse_attrvals(tile, slice_info, table, attrids.cls_attrids, 'CLS')
        return cls_cache[key]

    # flip-flop kinds, and their clock enables
    n, bad, ex = check_dffs(M['cells'], bels, cls_attrs, attrids.cls_attrvals)
    print('flip-flops', n, 'different kind', bad, ex.most_common(6))

    # distributed LUT-RAM (only printed when present so Lamplit 1.0 cells.txt stays exact)
    rn, rbad, rsamples = check_ram16sdp4(M['cells'], bels, cls_attrs, attrids.cls_attrvals)
    if rn:
        for sample in rsamples:
            print(*sample)
        print('ram16sdp4', rn, 'different', rbad)

    if len(sys.argv) > 3:
        print('MISS', [q for q in sorted(miss) if 'VCC' not in q[3]][:int(sys.argv[3])])
        print('EXTRA', sorted(extra)[:int(sys.argv[3])])


if __name__ == '__main__':
    main()
