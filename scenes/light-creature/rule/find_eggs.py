# SPDX-License-Identifier: GPL-3.0-only
# Tries all 65,535 eggs in the creature's room and prints the ones that live longest. The console plays them step for step the same way
from rule import *
import sys
sp = load(); seeds = np.arange(1, 65536); out = np.zeros(65535, np.int64); n = int(sys.argv[1]) if len(sys.argv) > 1 else 100000
eggs(seeds, tuple(sp['start']), *parts(sp), room(sp), np.array(sp['walls']), n, out); q = np.argsort(-out, kind='stable')
print('hatched: %.1f of 100' % (100 * (out > 400).mean())); print('egg: steps, minutes'); [print('%6d: %6d %5.1f' % (seeds[i], out[i], out[i] / 14.9 / 60)) for i in q[:16]]
