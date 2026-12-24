# SPDX-License-Identifier: GPL-3.0-only
# The light of the creature at 825 places over the lake at dusk, worked out with the light engine: work/places.rgb. A creature (shape.npy)
# is put into the engine's field as a lamp, and its light spreads by holographic radiance cascades (Freeman, Sannikov, Margel, 2025).
# 33 rows of places, 4 dots apart, 25 in a row, 8 dots apart, every second row 4 dots to the right. Needs ../../sunset-wind/make/work/layers.bin
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '../../sunset-wind/make'))
from multiprocessing import Pool
from layers import Hours, light, np
px, mark, air, _ = Hours()[158]; shape = np.load(os.path.join(HERE, 'shape.npy')) / 63.; LAMP = np.array((620, 360, 120.))
water = np.zeros((144, 160), bool); water[80:112] = (mark[80:112] & 15) < 14
light(px, mark, air); dusk = light(px, mark, air)   # the light needs a picture to settle
def place(p):
    j, i = p; y, x = -16 + 4 * j, -16 + 8 * i + (j & 1) * 4; k = 3 * min(1, max(0, (112 - y) / 32)); o = dusk   # it fades while it dives
    if k > 0:
        A = np.zeros((288, 320)); A[y + 56:y + 88, x + 64:x + 96] = shape; g = A[72:216, 80:240].reshape(72, 2, 80, 2).mean((1, 3))
        o = light(px, mark, air, np.minimum(65535, g[:, :, None] ** 1.3 * LAMP * k).astype(np.uint16))
    d = o.astype(float) - dusk; m = np.zeros_like(d); m[80:112] = d[79:47:-1]; row = np.arange(144)[:, None, None]   # the lake mirrors what the light does to the shore
    return np.clip((o + np.where(water[..., None], np.maximum(0, m * (.75 - .25 * np.clip((row - 80) / 32, 0, 1)) - d * .5), 0)) * 255 / 63 + .5, 0, 255).astype(np.uint8)
if __name__ == '__main__':
    os.makedirs(os.path.join(HERE, 'work'), exist_ok=True)
    with Pool() as p: np.array(p.map(place, [(j, i) for j in range(33) for i in range(25)], chunksize=16)).tofile(os.path.join(HERE, 'work/places.rgb'))
    print('work/places.rgb: 825 pictures')
