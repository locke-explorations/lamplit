#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Packs the developer kit, unpacks it somewhere else and does what START-HERE.txt says: python3 tools/test_dev_kit.py
Needs Node.js. With GBDK_HOME=/path/to/gbdk or RGBDS=/path/to/rgbds/ it also builds the starter games, the garden and the scenes."""
import os, pathlib, re, shutil, stat, subprocess, sys, tempfile, urllib.request, zipfile
top = pathlib.Path(__file__).resolve().parents[1]; sys.dont_write_bytecode = True; sys.path.insert(0, str(top / 'tools'))
import package_kit as kit

def run(*args, cwd, **more):
    done = subprocess.run([str(a) for a in args], cwd=cwd, capture_output=True, text=True, timeout=180, **more)
    if done.returncode: sys.exit(f'FAILED: {" ".join(map(str, args))}\n{done.stdout}{done.stderr}')
    return done.stdout

def say(what): print('ok  ', what)

with tempfile.TemporaryDirectory() as tmp:
    tmp = pathlib.Path(tmp).resolve(); place = tmp / 'My Downloads'; place.mkdir()
    print(run(sys.executable, '-I', '-B', top / 'tools/package_kit.py', place, cwd=tmp).strip())
    pack, = place.glob('*.zip')
    if pack.read_bytes() != kit.pack(): sys.exit('FAILED: packing twice gives two different files')
    with zipfile.ZipFile(pack) as z:
        for i in z.infolist():
            if not i.filename.startswith(kit.NAME + '/') or '..' in i.filename or '\\' in i.filename: sys.exit(f'FAILED: odd name {i.filename}')
            out = pathlib.Path(z.extract(i, place)); os.chmod(out, i.external_attr >> 16 & 0o777)
    here = place / kit.NAME; say('the same files give the same zip, and it unpacks')

    for f in here.rglob('*.md'):
        for target in re.findall(r'\]\(([^)\s]+)\)', re.sub(r'^```.*?^```', '', f.read_text(encoding='utf-8'), flags=re.S | re.M)):
            if not re.match(r'[a-z]+:|#', target) and not (f.parent / target.partition('#')[0]).exists(): sys.exit(f'FAILED: {f.name} links to {target}, which is not in the kit')
    for f in here.rglob('*.md'):  # a command runs a file that is here, or the guide says it is for the repository
        said = ''
        for part in f.read_text(encoding='utf-8').split('\n\n'):
            for name in re.findall(r'\b(?:node|python3) ((?:kit|tools|baked|emulator)/[\w./-]*\w)', part):
                if not (here / name).is_file() and 'in the repository' not in (said + part).lower(): sys.exit(f'FAILED: {f.relative_to(here)} says to run {name}, which is not in the kit')
            said = part
    start = (here / 'START-HERE.txt').read_text(encoding='utf-8')
    for name in re.findall(r'\bkit/[\w./-]*\w', start):
        if not (here / name).exists(): sys.exit(f'FAILED: START-HERE.txt names {name}, which is not in the kit')
    say('every link and every command in the guides, and every file in START-HERE.txt, is there')

    node = shutil.which('node') or sys.exit('Needs Node.js'); cli = here / 'kit/lamplit.js'
    if not cli.stat().st_mode & stat.S_IXUSR: sys.exit('FAILED: lamplit.js is not executable')
    if run(node, cli, '--version', cwd=tmp).split()[-1] != kit.VERSION: sys.exit(f'FAILED: lamplit.js does not say version {kit.VERSION}')
    run(node, cli, '--help', cwd=tmp)
    if 'Node.js' not in subprocess.run([node, cli, 'doctor'], cwd=tmp, capture_output=True, text=True, timeout=60).stdout: sys.exit('FAILED: doctor says nothing')
    garden = here / 'kit/example/gbdk/garden.gbc'
    if 'Lit:            yes' not in run(node, cli, 'inspect', garden, cwd=tmp): sys.exit('FAILED: the garden is not lit')
    run(node, cli, 'preview', garden, '--mode', 'split', '-o', tmp / 'garden.png', cwd=tmp)
    scenes = sorted((here / 'kit/scenes').glob('*/*.gbc'))
    if len(scenes) < 5: sys.exit('FAILED: no scenes')
    for scene in scenes:
        if 'Lit:            yes' not in run(node, cli, 'inspect', scene, cwd=tmp): sys.exit(f'FAILED: {scene.name} is not lit')
    tables = sorted((here / 'kit/presets').glob('*.table'))
    if not tables: sys.exit('FAILED: no light tables')
    for table in tables:
        for to in ('gbdk', 'rgbds'): run(node, cli, 'table', table, '--to', to, '--name', 'my_light', '-o', tmp / f'{table.stem}.{to}', cwd=tmp)
    run(node, cli, 'bundle', garden, tables[0], '-o', tmp / 'garden.lamplit', cwd=tmp); run(node, cli, 'bundle', 'verify', tmp / 'garden.lamplit', cwd=tmp)
    say(f'lamplit.js shows, packs and converts, with {len(tables)} light tables and {len(scenes)} scenes')

    def listens(project):  # "make dev" without building: the editor answers on this computer
        server = subprocess.Popen([node, cli, 'dev', '.', '--no-make', '--port', '0'], cwd=project, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        try:
            lines = []
            for line in server.stdout:
                lines.append(line); at = re.search(r'http://127\.0\.0\.1:\d+/\S*', line)
                if at: break
            else: sys.exit('FAILED: dev stopped\n' + ''.join(lines))
            with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(at[0], timeout=20) as page:
                if b'Light it for me' not in page.read(): sys.exit('FAILED: dev does not show the editor')
        finally: server.terminate(); server.wait(20)

    clean = {k: v for k, v in os.environ.items() if k not in ('MAKEFLAGS', 'MFLAGS', 'LAMPLIT_CLI', 'LCC')}
    for name, where in (('gbdk', 'GBDK_HOME'), ('rgbds', 'RGBDS')):
        run(node, cli, 'init', 'my ' + name, '--scene', 'campfire', '--kit', name, '--name', 'my_game', cwd=here)
        run(node, cli, 'init', 'blank ' + name, '--blank', '--kit', name, '--name', 'my_game', cwd=here)
        listens(here / f'my {name}')
        if not os.environ.get(where): print(f'--   {name}: started a game, not built. Set {where} to build it'); continue
        game = here / f'my {name}'; tool = f'{where}={os.environ[where]}'
        said = {goal: run('make', tool, goal, cwd=game, env=clean) for goal in ('my_game.gbc', 'inspect', 'preview', 'bundle')}
        if 'Lit:            yes' not in said['inspect']: sys.exit(f'FAILED: the new {name} game is not lit')
        if not all((game / 'generated' / f).is_file() for f in ('preview.png', 'my_game.lamplit')): sys.exit(f'FAILED: no preview or bundle from the {name} game')
        run('make', tool, 'my_game.gbc', cwd=here / f'blank {name}', env=clean)
        example = here / 'kit/example' / name; was = (example / 'garden.gbc').read_bytes(); run('make', '-B', tool, 'garden.gbc', cwd=example, env=clean)
        say(f'{name}: a new game builds, lights up and packs, from a scene and from a blank start. The garden builds ' + ('to the same file' if (example / 'garden.gbc').read_bytes() == was else 'to another file, as other versions of the tool do'))
        for scene in scenes: run('make', '-B', tool, scene.name, cwd=scene.parent / name, env=clean)
        say(f'{name}: all {len(scenes)} scenes build from the unpacked kit')
print('all good')
