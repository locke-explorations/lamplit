# SPDX-License-Identifier: GPL-3.0-only
# Breeds creatures: python3 breed.py seconds seed. Starts from species.json, changes numbers a little, and keeps what lives longer between
# the walls, heals more bites and hatches more often. Writes bred-SEED.json. The one in the cartridge comes from several rounds like this one
import sys, time, copy
from rule import *
SEEDS = np.array([i * 131 + 7 for i in range(200)]); OPEN = np.array([-9000, 9000, -16, 116])
def newborn(sp):   # a grown creature to test with
    A = np.zeros((32, 32), np.int64); egg(sp['eggs'][0], A); st = np.array([0, 999, -999]); p = parts(sp)
    for _ in range(300): step(A, *p, st)
    return A
def fit(sp, A):
    try: p = parts(sp)
    except ValueError: return None
    if p[1].min() < -128 or max(sp['walls']) > 11: return None
    A = A.copy(); st = np.array([0, 999, -999])
    for _ in range(150): step(A, *p, st)
    if not 500 < A.sum() < 8000 or st[0] > 250 or st[1] < 0 or st[2] > 245: return None
    w = np.array(sp['walls']); o = np.zeros((48, 2), np.int64); grown(A, *p, room(sp), w, 1200, 0, 1, o); a = np.log(o[:, 0] + 1).mean()
    if a > 6.7: grown(A, *p, room(sp), w, 12000, 0, 1, o); a = np.log(o[:, 0] + 1).mean()
    if a < 5.5: return a, A
    b = np.zeros((48, 2), np.int64); grown(A, *p, OPEN, w, 1500, 90, 1, b); h = np.zeros(200, np.int64); eggs(SEEDS, tuple(sp['start']), *p, OPEN, w, 400, h)
    return a + 1.5 * b[:, 1].mean() / 16 + 10 * min((h >= 400).mean(), .08), A
if __name__ == '__main__':
    seconds, seed = float(sys.argv[1]), int(sys.argv[2]); rng = np.random.default_rng(seed); t0 = time.time(); first = load(); r = fit(first, newborn(first)); pop = [(r[0], first, r[1])]; n = 0
    while time.time() - t0 < seconds:
        _, sp, A = pop[min(len(pop) - 1, int(rng.exponential(4)))]; q = copy.deepcopy(sp); e = rng.choice([0, .003, .01, .03]); n += 1; near = lambda v, k=1: float(v * (1 + k * e * rng.normal()))
        q.update(weights=[near(v) for v in sp['weights']], scale=int(round(near(sp['scale']))), mu=near(sp['mu']), sigma=near(sp['sigma']), T=float(np.clip(near(sp['T'], 2), 5.7, 9)))
        if e == 0 or rng.random() < .4: w = q['walls']; w[rng.integers(len(w))] = int(rng.integers(0, 11)); w += [int(rng.integers(1, 10))] if len(w) < 9 and rng.random() < .2 else []
        r = fit(q, A)
        if r and (len(pop) < 20 or r[0] > pop[-1][0]): pop = sorted(pop + [(r[0], q, r[1])], key=lambda v: -v[0])[:20]
    print(n, 'tried; best', [round(float(v[0]), 2) for v in pop[:5]], 'the one in the cartridge:', round(float(fit(first, newborn(first))[0]), 2)); json.dump(pop[0][1], open(f'bred-{seed}.json', 'w'), indent=1)
