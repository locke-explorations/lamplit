#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Checks the repository itself, not the light: python3 tools/check_repo.py
Checksums, links in the guides, copies that have to stay the same, what is inside the zips and the player, license lines, scripts.
Needs Python 3.8 or newer and nothing else. Ends with 0, or lists what is wrong and ends with 1."""
import ast, base64, gzip, hashlib, html, json, pathlib, re, subprocess, symtable, sys, urllib.parse, zipfile, zlib
if __package__:
    from . import check_player
else:
    import check_player
top = pathlib.Path(__file__).resolve().parent.parent
FILES, FILE_SET, KNOWN, wrong = [], set(), set(), []

def load_repo(root=None):
    global top, FILES, FILE_SET, KNOWN, wrong
    if root is not None:
        top = pathlib.Path(root).resolve()
    raw = subprocess.run(['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'],
                         cwd=top, capture_output=True, check=True).stdout.decode('utf-8').split('\0')
    FILES = sorted({f for f in raw if f and (top / f).is_file()})
    FILE_SET = set(FILES)
    KNOWN = FILE_SET | {str(p) for f in FILES for p in pathlib.PurePosixPath(f).parents}
    wrong = []

def bad(what): wrong.append(what)
data = lambda f: (top / f).read_bytes()
text = lambda f: (top / f).read_text(encoding='utf-8')
sha = lambda f: hashlib.sha256(data(f)).hexdigest()

def checksums():
    n = 0
    for f in FILES:
        folder = f.rpartition('/')[0]
        if f == 'SHA256SUMS' or f.endswith('/SHA256SUMS'):
            for line in text(f).splitlines():
                line = line.strip()
                if not line: continue
                parts = line.split(maxsplit=1)
                if len(parts) != 2: bad(f'{f}: malformed line {line!r}'); continue
                want, name = parts; n += 1; clean = name.lstrip('*'); it = f'{folder}/{clean}' if folder else clean
                if not re.fullmatch(r'[0-9a-f]{64}', want): bad(f'{f}: invalid SHA-256 {want!r}')
                elif it not in FILE_SET: bad(f'{f}: {name} is missing')
                elif sha(it) != want: bad(f'{it}: not the file that {f} names')
        elif f.endswith('/tested.sha256'): # one checksum: the cartridge named like its folder
            it = f'{folder}/{folder.rpartition("/")[2]}.gbc'; n += 1
            want = text(f).strip()
            if not re.fullmatch(r'[0-9a-f]{64}', want): bad(f'{f}: invalid SHA-256 {want!r}')
            elif it not in FILE_SET: bad(f'{f}: {it} is missing')
            elif sha(it) != want: bad(f'{it}: not the cartridge that was tested, see {f}')
    return f'{n} checksums'

SITE = 'https://locke-explorations.github.io/lamplit/'; HUB = 'https://github.com/locke-explorations/lamplit/'
def headings(f):
    seen, out = {}, set()
    for line in re.sub(r'^```.*?^```', '', text(f), flags=re.S | re.M).splitlines():
        m = re.match(r'#{1,6}\s+(.*)', line)
        if not m: continue
        words = re.sub(r'\[([^\]]*)\]\([^)]*\)', r'\1', m[1]).strip().lower()
        a = re.sub(r'[^\w\- ]', '', words).replace(' ', '-'); k = seen.get(a, 0); seen[a] = k + 1; out.add(f'{a}-{k}' if k else a)
    return out

REFERENCE = re.compile(r'^ {0,3}\[([^\]\n]+)\]:\s*(<[^<>\n]+>|[^\s<>]+)(?=\s|$).*$', re.M)

def links():
    n = 0
    scene_ids = None
    for f in FILES:
        if not f.endswith(('.md', '.html')) or f in ('emulator/web/template.html', 'baked/page/template.html', 'kit/editor/editor.src.html'): continue # those three become pages in other folders
        t = text(f)
        if f.endswith('.html'): found = re.findall(r'(?:(?:href|src)="|content="(?=https:))([^"$`]+)"', re.sub(r'<script.*?</script>', '', t, flags=re.S))
        else:
            t = re.sub(r'`[^`\n]*`(?!\])', '', re.sub(r'^\s*```.*?^\s*```', '', t, flags=re.S | re.M))
            found = re.findall(r'\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)', t) + re.findall(r'(?:href|src|srcset)="([^"]+)"', t) + [m[2].strip("<>") for m in REFERENCE.finditer(t)]
        for link in found:
            link = html.unescape(link); here = f.rpartition('/')[0]
            m = re.match(re.escape(HUB) + r'(?:blob|tree|raw)/(?:main|HEAD)/(.*)', link)
            if link.startswith(SITE): link, here = link[len(SITE):] or 'index.html', ''
            elif m: link, here = m[1], ''
            elif re.match(r'[a-z][a-z0-9+.-]*:|//', link) or f.endswith('.html') and not re.search(r'\.\w+(#|$)', link): continue
            path, _, anchor = link.partition('#'); path = urllib.parse.unquote(path.partition('?')[0]); n += 1; parts = here.split('/') if here and path else []
            for p in path.split('/'):
                if p == '..':
                    if not parts: bad(f'{f}: {link} leaves the repository'); break
                    parts.pop()
                elif p not in ('', '.'): parts.append(p)
            else:
                it = '/'.join(parts) if path else f
                if it and it not in KNOWN: bad(f'{f}: {link} leads nowhere')
                elif anchor and it == 'play.html' and it in FILE_SET:
                    # The player compares location.hash literally and falls back to Lakeside.
                    if scene_ids is None:
                        try:
                            scene_ids = {g['id'] for g in check_player.scenes(text(it))}
                        except ValueError as error:
                            bad(f'{it}: {error}')
                            scene_ids = set()
                    if scene_ids and anchor not in scene_ids:
                        bad(f'{f}: no scene #{anchor} in {it}')
                elif anchor and it.endswith('.md') and it in FILE_SET and anchor.lower() not in headings(it): bad(f'{f}: no heading #{anchor} in {it}')
    return f'{n} links'

SAME = ['emulator/core/light.c scenes/lakeside-walk/light/light.c', 'emulator/core/light.h scenes/lakeside-walk/light/light.h',
        'scenes/lakeside-day/light.c baked/sunset/lakeside/light.c', 'scenes/lakeside-day/light.h baked/sunset/lakeside/light.h scenes/lakeside-night/light.h', # the kit of 1.0, which these cartridges were made with
        'baked/lanterns/lanterns.gbc baked/lanterns/out/scene.gbc', 'emulator/web/ucity-night.table scenes/test-garden/city-night.table', 'kit/LICENSE music/LICENSE',
        'chip/layout/mkhex.py scenes/lakeside-day/mkhex.py scenes/lakeside-night/mkhex.py', 'baked/sunset-water/program/splash.s scenes/sunset-wind/program/splash.s']
def copies():
    groups = [s.split() for s in SAME]; plugin = 'baked/player/gbstudio/lamplit/'; example_plugin = 'baked/player/gbstudio/example/plugins/lamplit/'
    groups += [[f, f.replace('/lamplit/', '/example/plugins/lamplit/', 1)] for f in FILES if f.startswith(plugin)]
    for first, *rest in groups:
        if first not in FILE_SET: bad(f'{first} is missing'); continue
        want = data(first)
        for f in rest:
            if f not in FILE_SET: bad(f'{f} is missing, a copy of {first}')
            elif data(f) != want: bad(f'{f} has to be the same as {first}')
    for f in FILES:
        if f.startswith(example_plugin):
            source = f.replace('/example/plugins/lamplit/', '/lamplit/', 1)
            if source not in FILE_SET:
                bad(f'{f} has no matching source file {source}')
    return f'{sum(len(g) - 1 for g in groups)} copies'

def new_files(patch): # the files a patch brings along, whole
    out = {}
    for part in re.split(r'^diff --git ', text(patch), flags=re.M)[1:]:
        header, sep, body = part.partition('\n@@')
        if '\nnew file mode ' not in header: continue
        m = re.match(r'a/\S+ b/(\S+)', header)
        if not m: continue
        out[m[1]] = [l[1:] for l in body.split('\n') if l.startswith('+')] if sep else []
    return out

STARTER = 'baked/player/gbstudio/lamplit-gb-studio-starter-1.1.0.zip'
KIT = 'kit/download/lamplit-dev-kit-2.0.0.zip'
PINNED = (
    ('README.md', KIT, False),
    ('kit/README.md', KIT, False),
    ('README.md', 'scenes/lamplit-cartridges.zip', False),
    ('scenes/README.md', 'scenes/lamplit-cartridges.zip', False),
    ('chromatic/README.md', 'chromatic/lamplit-chromatic.zip', True),
    ('README.md', STARTER, False),
    ('baked/player/gbstudio/README.md', STARTER, False),
)

def starter_links(guide):
    # Recognize the guides' link forms. Leave fenced and indented examples out.
    lines, fence = [], ''
    for line in re.sub(r'<!--.*?-->', '', guide, flags=re.S).splitlines():
        if fence:
            marker = line.strip()
            if marker.startswith(fence) and not marker.strip(fence[0]):
                fence = ''
        elif opening := re.match(r' {0,3}(`{3,}|~{3,})', line):
            fence = opening[1]
        elif not line.startswith(('    ', '\t')):
            lines.append(line)
    guide = re.sub(r'(`+)[^\n]*?\1', '', '\n'.join(lines))
    # Count uses, not definitions. The first definition of a label wins.
    refs = {}
    def key(label):
        return ' '.join(label.casefold().split())
    def record(match):
        refs.setdefault(key(match[1]), match[2].strip('<>'))
        return ''
    guide = REFERENCE.sub(record, guide)
    name = STARTER.rsplit('/', 1)[-1]
    links = re.finditer(
        r'''!?\[((?:[^\[\]]|\[[^\[\]\n]*\])*)\]              # label, including a badge
            (?:\(\s*(<[^<>\s]+>|[^)\s<>]+)                  # inline destination
               (?:\s+(?:"[^"\n]*"|'[^'\n]*'|\([^()\n]*\)))?\s*\)
              |\[([^\]\n]*)\])?                             # or reference
            |<a\b[^>]*?\shref\s*=\s*['"]([^'"]+)['"]        # HTML link
            |<(https?://[^<>\s]+)>                          # autolink
            |(?<!\S)(https?://github\.com/[^\s<>"']+)(?=\s|$)  # bare GitHub URL
        ''', guide, re.I | re.X)
    for match in links:
        if match[0].startswith('!'):
            continue
        label, inline, ref, anchor, auto, bare = match.groups()
        if bare:
            url = bare.rstrip('.,;:!?*_~')
        elif inline:
            url = inline.strip('<>')
        else:
            url = anchor or auto or refs.get(key(ref or label), '')
        # Recognize old versions too, then validate the original URL verbatim.
        path = urllib.parse.unquote(re.split(r'[?#]', html.unescape(url), 1)[0])
        filename = path.rsplit('/', 1)[-1].lower()
        if filename.startswith(name) or re.fullmatch(r'lamplit-gb-studio-starter-v?\d[\w.+-]*\.zip', filename):
            yield url

def pinned():
    n = 0
    for f, zip_, need_sum in PINNED:
        if f not in FILE_SET:
            bad(f'{f} is missing')
            continue
        if zip_ not in FILE_SET:
            bad(f'{f}: {zip_} is missing')
            continue
        guide, wanted = text(f), sha(zip_)
        if need_sum and f'`{wanted}`' not in guide:
            bad(f'{f}: put the checked SHA-256 of {zip_} in the guide')
        if zip_ == STARTER:
            downloads = list(starter_links(guide))
            expected = 2 if f == 'README.md' else 1
            if len(downloads) != expected:
                bad(f'{f}: expected {expected} download link{"s" if expected != 1 else ""} to {zip_}, found {len(downloads)}')
        else:
            found_links = re.findall(r'\[([^\]\n]*)\]\(([^)\n]*)\)', guide)
            name = zip_.rsplit('/', 1)[-1].lower()
            downloads = [url for label, url in found_links if name in (label + ' ' + url).lower()]
            if len(downloads) != 1:
                bad(f'{f}: expected one direct link to {zip_}')
                continue
        for url in downloads:
            pin = re.fullmatch(re.escape(HUB + 'raw/') + r'([0-9a-f]{40})/' + re.escape(zip_), url)
            if not pin:
                bad(f'{f}: use the full commit ID and exact path for the download')
                continue
            commit = pin[1]
            kind = subprocess.run(['git', 'cat-file', '-t', commit], cwd=top, capture_output=True)
            if kind.returncode != 0 or kind.stdout != b'commit\n':
                bad(f'{f}: expected a commit at {commit}. Check the available Git history.')
                continue
            old = subprocess.run(['git', 'cat-file', 'blob', f'{commit}:{zip_}'], cwd=top, capture_output=True)
            if old.returncode != 0:
                bad(f'{f}: cannot read {zip_} at {commit}')
                continue
            if hashlib.sha256(old.stdout).hexdigest() != wanted:
                bad(f'{f}: the download link gives another file than {zip_}')
                continue
            n += 1
    return f'{n} pinned downloads'

def patches():
    head = lambda lines: [l for l in lines if not re.match(r'(//|/\*|#) ?(SPDX-License-Identifier|Copyright \(C\) 2026 locke)', l)]; n = 0
    for patch, folder, names in (('chip/patch/chromatix-81ce565-light.patch', 'chip/engine/', 'light_engine.v light_tap.v tables.vh dispinit.hex dsp_model.v'), ('emulator/sameboy-1.0.5-light.patch', 'emulator/core/', 'light.c light.h')):
        inside = {k.rpartition('/')[2]: v for k, v in new_files(patch).items()}
        for name in names.split():
            n += 1; same = head(inside.get(name, [])) == head(text(folder + name).splitlines())
            if not same: bad(f'{patch}: {name} in it is not {folder}{name}')
    # The records cover the v1.0 patch at de05e793c9ecd0f46717f0accc92e4f6b3c04ebe.
    # The current patch has its own source comparisons above.
    check_recorded_patch(text('chip/sim/runs/README.md'))
    return f'{n} files inside patches'

def check_recorded_patch(notes):
    digest = 'aa6bdcae2554ecc0086148c88b3d91d4eabc7dcf84995782ec466b7933106bd0'
    record = digest + '  chromatix-81ce565-light.patch, as in Lamplit 1.0'
    blocks = re.findall(r'^SHA-256:[ \t]*\n\n```\n([^`]+)\n```$', notes, re.M)
    rows = [line for block in blocks for line in block.splitlines() if '.patch' in line.lower()]
    if len(blocks) != 1 or rows != [record]:
        bad('chip/sim/runs: expected the one recorded patch and SHA-256 for Lamplit 1.0')

ZIP_EXACT_TEXT = {
    'chromatic/lamplit-chromatic.zip': {
        'lamplit-chromatic/NOTICES.txt': 'chromatic/NOTICES.md',
        'lamplit-chromatic/LICENSE.txt': 'LICENSE',
    },
    'scenes/lamplit-cartridges.zip': {
        'lamplit-cartridges/LICENSE.txt': 'LICENSE',
    },
}

def _safe_zip_member(name):
    if not name or name.startswith('/') or '\\' in name or '\x00' in name:
        return False
    parts = name.rstrip('/').split('/')
    return all(part not in ('', '.', '..') for part in parts)

def packed():
    names = {}; n = 0
    for f in FILES: names.setdefault(sha(f), f)
    for z in ('scenes/lamplit-cartridges.zip', 'chromatic/lamplit-chromatic.zip'):
        if z not in FILE_SET:
            bad(f'{z}: missing archive')
            continue
        try:
            with zipfile.ZipFile(top / z) as zf:
                seen = set()
                expected_texts = dict(ZIP_EXACT_TEXT.get(z, ()))
                for i in zf.infolist():
                    if not _safe_zip_member(i.filename):
                        bad(f'{z}: unsafe entry path {i.filename!r}')
                        continue
                    if i.filename in seen:
                        bad(f'{z}: duplicate entry {i.filename}')
                        continue
                    seen.add(i.filename)
                    if ((i.external_attr >> 16) & 0o170000) == 0o120000:
                        bad(f'{z}: unexpected symlink entry {i.filename}')
                        continue
                    if i.is_dir(): continue
                    member_bytes = zf.read(i)
                    if i.filename in expected_texts:
                        src = expected_texts.pop(i.filename)
                        n += 1
                        if src not in FILE_SET or member_bytes != data(src):
                            bad(f'{z}: {i.filename} does not match {src}')
                        continue
                    if i.filename.endswith('.txt'): continue
                    n += 1
                    if hashlib.sha256(member_bytes).hexdigest() not in names: bad(f'{z}: {i.filename} in it is none of the files here. Pack it again')
                for missing_entry in sorted(expected_texts):
                    bad(f'{z}: missing {missing_entry}')
        except (zipfile.BadZipFile, zlib.error, EOFError) as e:
            bad(f'{z}: invalid ZIP archive ({e})')
    play = text('play.html')
    _, sep, tail = play.partition('const GAMES = ')
    if not sep: bad('play.html: missing const GAMES'); games, games_raw = [], ''
    else:
        try:
            games, end = json.JSONDecoder().raw_decode(tail); games_raw = tail[:end]
        except json.JSONDecodeError as e:
            bad(f'play.html: malformed const GAMES JSON ({e})'); games, games_raw = [], ''; sep = ''
    for g in games: # each scene in the player is a cartridge from this repository. uCity isn't ours and has no file here
        scene_id = g.get('id') if isinstance(g, dict) else None
        if not isinstance(scene_id, str):
            bad('play.html: scene missing string id')
            continue
        rom = g.get('rom')
        if rom is None:
            companion_path = f'play/{scene_id}.js'
            if companion_path not in FILE_SET:
                bad(f'player: missing {companion_path}')
                continue
            m = re.search(r"scene\('" + re.escape(scene_id) + r"', (.*)\)\s*$", text(companion_path), re.S)
            if not m:
                bad(f'player: malformed scene registration in {companion_path}')
                continue
            try:
                rom = json.loads(m[1]).get('rom')
            except (json.JSONDecodeError, AttributeError):
                bad(f'player: malformed JSON in {companion_path}')
                continue
        n += 1
        if scene_id != 'ucity':
            try:
                rom_bytes = gzip.decompress(base64.b64decode(rom, validate=True))
            except (TypeError, ValueError, OSError, EOFError, zlib.error) as e:
                bad(f'player: {g.get("name", scene_id)} has unreadable ROM ({e})')
                continue
            if hashlib.sha256(rom_bytes).hexdigest() not in names:
                bad(f'player: {g["name"]} in it is none of the cartridges here. Run emulator/web/make_page.py')
    core = text('emulator/core/lightcore.js')
    if core not in play: bad('play.html: the emulator in it is not emulator/core/lightcore.js')
    elif sep:
        expected = (text('emulator/web/template.html')
                    .replace('/*LIGHTCORE*/', core)
                    .replace('/*GAMES*/', 'const GAMES = ' + games_raw)
                    .replace('<script>', '<!--\n' + text('emulator/web/NOTICES.txt') + '-->\n<script>', 1))
        if play != expected: bad('play.html: does not match emulator/web/template.html (with lightcore.js, GAMES and NOTICES.txt)')
    return f'{n} files inside the zips and the player'

CODE = re.compile(r'(\.(py|js|c|h|cpp|s|asm|inc|v|sv|vh|vlt|sh|ys|sdc)|/Makefile)$'); MIT = ('kit/', 'music/', 'baked/', 'emulator/'); NOT_MIT = ('baked/sunset/', 'baked/sunset-water/', 'emulator/tests/')
def licenses():
    listed = [p for a in re.findall(r'^path = (.*)$', text('REUSE.toml'), re.M) for p in re.findall(r'"([^"]+)"', a)]; n = 0
    for p in listed:
        if '*' not in p and p not in KNOWN: bad(f'REUSE.toml: {p} is missing')
    own = lambda f: any(f == p or p.count('/') > 2 and p.endswith('/**') and f.startswith(p[:-2]) for p in listed) # an entry for a whole folder like baked/ isn't enough for code
    for f in FILES:
        if not CODE.search(f): continue
        n += 1; m = re.search(r'SPDX-License-Identifier: ([\w.+-]+)', '\n'.join(text(f).split('\n')[:12]))
        if not m:
            if not own(f): bad(f'{f}: no license line, and no entry of its own in REUSE.toml')
        elif f.startswith(MIT) and not f.startswith(NOT_MIT) and m[1] not in ('MIT', 'CC0-1.0'): bad(f'{f}: {m[1]}, but this folder is for people who sell their games')
    return f'{n} license lines'

def scripts():
    raw = subprocess.run(['git', 'ls-files', '-s', '-z'], cwd=top, capture_output=True, check=True).stdout.decode('utf-8')
    modes = {l.split('\t', 1)[1]: l[:6] for l in raw.split('\0') if l}; n = 0
    for f in FILES:
        if not f.endswith('.sh'): continue
        n += 1
        if f in modes:
            if modes[f] != '100755': bad(f'{f}: not executable. git update-index --chmod=+x {f}')
        elif not ((top / f).stat().st_mode & 0o111):
            bad(f'{f}: not executable. chmod +x {f}')
        if not data(f).startswith(b'#!'): bad(f'{f}: the first line has to say which shell runs it')
        if b'\r' in data(f): bad(f'{f}: Windows line ends')
    return f'{n} scripts'

def pools():
    """On a Mac, and on Linux from Python 3.14 on, each process of a multiprocessing Pool imports the script anew. So the Pool has to be
    below if __name__ == '__main__', and no function may use what is only made there."""
    n = 0
    for f in FILES:
        if not f.endswith('.py') or not re.search(r'\bPool\(', text(f)): continue
        body = ast.parse(text(f), f).body; calls = lambda part: any(isinstance(c, ast.Call) and getattr(c.func, 'id', getattr(c.func, 'attr', '')) == 'Pool' for c in ast.walk(part))
        if not any(map(calls, body)): continue
        n += 1; guard = [s for s in body if isinstance(s, ast.If) and '__name__' in ast.dump(s.test)]; rest = [s for s in body if s not in guard]
        made = lambda parts: {x.id for s in parts for x in ast.walk(s) if isinstance(x, ast.Name) and isinstance(x.ctx, ast.Store)}
        late = made(guard) - made(rest); used = set(); tables = [t for t in symtable.symtable(text(f), f, 'exec').get_children() if not any(g.lineno <= t.get_lineno() <= g.end_lineno for g in guard)]
        while tables: t = tables.pop(); tables += t.get_children(); used |= {s.get_name() for s in t.get_symbols() if s.is_global()}
        if any(calls(s) for s in rest): bad(f"{f}: Pool() outside of if __name__ == '__main__'. On a Mac every process would start another Pool")
        for name in sorted(late & used): bad(f"{f}: {name} is made below if __name__ == '__main__', so the processes of the Pool don't have it on a Mac")
    return f'{n} scripts with a Pool'

def main():
    if len(sys.argv) != 1:
        sys.exit(__doc__)
    load_repo()
    for check in (checksums, links, copies, pinned, patches, packed, licenses, scripts, pools): print('checked', check())
    for w in wrong: print('WRONG:', w)
    print(f'{len(wrong)} wrong' if wrong else 'all good'); sys.exit(bool(wrong))

if __name__ == '__main__':
    main()
