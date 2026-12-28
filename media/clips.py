#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Makes the short moving pictures for the guides: python3 clips.py [name ...]
It plays the cartridges in the emulator, so every dot is the one the cartridge shows. Two are cut out of films: the lakeside walk beside the live light, and the real console.
Animated WebP keeps all the colors, a GIF has 256. Each comes with a still, for people who have moving pictures switched off.
Needs Node.js, ffmpeg, img2webp (package "webp"), and Python with numpy and Pillow."""
import pathlib, subprocess, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw, ImageFont
here = pathlib.Path(__file__).resolve().parent; up = here.parent
TWO = ['Without the light', 'With the live light']
# name: cartridge, first refresh, last, one picture in so many refreshes, how much faster than real, keys, quality, labels when it shows two sides
CLIPS = {
    'turning-island': ('scenes/turning-island/turning-island.gbc', 440, 2250, 15, 3, '', 50, None),
    'sunset-wind': ('scenes/sunset-wind/sunset-wind.gbc', 660, 1640, 7.5, 1.5, '900:906:A', 45, None),
    'pond': ('baked/pond/pond.gbc', 60, 760, 5, 1, '160:164:A,260:264:B,380:440:RIGHT,480:484:DOWN,640:644:B', 70, None),
    'light-creature': ('scenes/light-creature/light-creature.gbc', 690, 1290, 5, 1, '800:806:A', 65, None),
    'sunset': ('baked/sunset-water/sunset.gbc', 400, 1100, 5, 1, '500:506:A', 45, None),
    'lakeside-night': ('scenes/lakeside-night/lakeside.gbc', 1560, 2010, 5, 1, '', 55, TWO),
    'lakeside-day': ('scenes/lakeside-day/lakeside.gbc', 400, 5400, 70, 14, '', 45, TWO),
    'lakeside-first': ('scenes/lakeside/lakeside.gbc', 400, 850, 5, 1, '', 45, TWO),
    'lakeside-walk': ('media/lakeside-walk.mp4', 14, 29, 10, 2, '', 45, ['An ordinary cartridge', 'The live light']),
}
HERO = 'on-a-real-chromatic' # the film from a phone beside the same moment of the same game in the emulator. A tap on RIGHT turned the walk around in both
FONT_CANDIDATES = (
    'DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/TTF/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/dejavu-sans-fonts/DejaVuSans-Bold.ttf',
    '/System/Library/Fonts/Helvetica.ttc',
    '/Library/Fonts/Arial Bold.ttf',
)
def run_cmd(cmd, **kw):
    r = subprocess.run(cmd, capture_output=True, **kw)
    if r.returncode != 0:
        err = r.stderr.decode('utf-8', 'replace').strip() if isinstance(r.stderr, bytes) else (r.stderr or '').strip()
        raise RuntimeError(f'{cmd[0]} failed (exit {r.returncode})' + (f':\n{err}' if err else ''))
    return r.stdout
def load_font(size):
    for name in FONT_CANDIDATES:
        try: return ImageFont.truetype(name, size)
        except OSError: pass
    try: return ImageFont.load_default(size=size)
    except TypeError: return ImageFont.load_default()
def play(rom, first, last, step, keys, sides):
    count = int((last - first) / step); tick = max(1, int(step)) if step == int(step) else 1; whole = count if tick == step else int(last - first)
    raw = run_cmd(['node', str(here / 'frames.js'), str(up / rom), str(first), str(whole), str(tick), keys, sides], cwd=here)
    f = np.frombuffer(raw, np.uint8).reshape(whole, -1, 144, 160, 3); return f if tick == step else f[[int(i * step) for i in range(count)]]
def cut(film, a, b, faster, top): # the film shows every dot four times as large
    raw = run_cmd(['ffmpeg', '-v', 'error', '-ss', str(a), '-t', str(b - a), '-i', str(up / film), '-vf', f'setpts=PTS/{faster},fps=12,crop=640:576:0:{top},scale=160:144:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
    return np.frombuffer(raw, np.uint8).reshape(-1, 144, 160, 3)
def make(name):
    source, a, b, step, faster, keys, quality, labels = CLIPS[name]; big = 3
    if source.endswith('.mp4'): parts = [cut(source, a, b, faster, top) for top in (664, 44)]; n = min(map(len, parts)); f = np.stack([p[:n] for p in parts], 1)
    else: f = play(source, a, b, step, keys, 'plain,lit' if labels else 'lit')
    f = f.repeat(big, 2).repeat(big, 3); n, sides, h, w, _ = f.shape
    if labels:
        bar = Image.new('RGB', (2 * w + 6, 40), (13, 13, 13)); d = ImageDraw.Draw(bar); font = load_font(21)
        for i, label in enumerate(labels): d.text((i * (w + 6) + w / 2, 20), label, (244, 236, 220), font=font, anchor='mm')
        f = np.concatenate([np.repeat(np.array(bar)[None], n, 0), np.concatenate([f[:, 0], np.full((n, h, 6, 3), 13, np.uint8), f[:, 1]], 2)], 1)
    else: f = f[:, 0]
    write(name, f, 83 if source.endswith('.mp4') else round(1000 * step / 59.7275 / faster), quality)
def write(name, f, ms, quality):
    with tempfile.TemporaryDirectory() as t:
        for i, x in enumerate(f): Image.fromarray(x).save(f'{t}/{i:04}.png', compress_level=1)
        run_cmd(['img2webp', '-loop', '0', '-sharp_yuv', '-lossy', '-q', str(quality), '-m', '4', '-d', str(ms), *sorted(map(str, pathlib.Path(t).glob('*.png'))), '-o', str(here / f'{name}.webp')])
    Image.fromarray(f[len(f) // 2]).save(here / f'{name}-still.webp', quality=80, method=6); print(f'{name}.webp: {len(f)} pictures, {(here / f"{name}.webp").stat().st_size // 1024} KB', flush=True)
def hero(start=5, seconds=9, fps=8, late=30.05): # 8 pictures a second are enough for a sunrise, and this one loads first of all
    n = seconds * fps; raw = run_cmd(['ffmpeg', '-v', 'error', '-ss', str(start), '-i', str(here / f'{HERO}.mp4'), '-frames:v', str(n), '-vf', f'fps={fps},crop=720:855:0:165,scale=512:608:flags=lanczos,hqdn3d=4:4:10:10', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
    phone = np.frombuffer(raw, np.uint8).reshape(n, 608, 512, 3); first = round((start + late) * 59.7275) + 306
    game = play('scenes/lakeside-night/lakeside.gbc', first, first + n * 60 / fps, 60 / fps, '571:575:RIGHT', 'plain,lit').repeat(2, 2).repeat(2, 3)
    page = Image.new('RGB', (840, 640), (13, 13, 13)); d = ImageDraw.Draw(page); font = load_font(16)
    for label, x, y in (('The same game on a real ModRetro Chromatic', 256, 16), ('Without the light (emulator)', 680, 16), ('With the light (emulator)', 680, 336)): d.text((x, y), label, (244, 236, 220), font=font, anchor='mm')
    f = np.repeat(np.array(page)[None], n, 0); f[:, 32:, :512] = phone; f[:, 32:320, 520:] = game[:, 0]; f[:, 352:, 520:] = game[:, 1]; write(HERO, f, round(1000 / fps), 24)
if __name__ == '__main__':
    for name in sys.argv[1:] or [HERO, *CLIPS]: hero() if name == HERO else make(name)
