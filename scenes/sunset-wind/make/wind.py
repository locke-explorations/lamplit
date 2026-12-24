# SPDX-License-Identifier: GPL-3.0-only
# The wind: 48 pictures of the moving trees and grass for every set of tiles. Needs work/layers.bin from layers.js.
#   python3 wind.py       all 16 sets, written to ../wind/      python3 wind.py 3     only set 3
# 1. Every plant of our picture gets a piece of the filmed branch (motion.npy): its 16 frequencies, held at the trunk or at its feet.
#    Added up again they give a motion that repeats without a seam after 48 pictures.
# 2. The leaves are moved in the LIT pictures of all 16 hours that share a set of tiles, so light and shadow move with them.
# 3. The colors stay as they are. Only the dots of the tiles are chosen anew, by direct binary search (Analoui and Allebach, 1992),
#    so that all 16 hours look right. A dot whose new color isn't there at all stays as it was.
import os, sys, subprocess
import cv2, numpy as np
from numba import njit
from layers import Hours, light, HERE
BAKED = os.path.join(HERE, '../../../baked/sunset-water/baked/'); OUT = os.path.join(HERE, '../wind/')
S = np.load(os.path.join(HERE, 'motion.npy')); D = Hours(); H, W, N = 144, 160, 48
EYE = np.array([1, 1.35, .85], np.float32); ROWS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 14, 16, 17]   # rows of tiles that move
yy, xx = np.mgrid[:H, :W].astype(np.float32); ramp = lambda d, a, b: np.clip((d - a) / (b - a), 0, 1)

# what is what in our picture, told by the unlit colors of one hour
px = D[60][0]; R, G, B = ((px >> 5 * k & 31).astype(int) for k in range(3))
leaf = (R >= 19) & (B <= 13) & (R > G + 4) & (yy < 80) & ~((R >= 27) & (G > 15) & (G < 20) & (B < 8) & (abs(xx - 81) < 12) & (yy > 50))  # not the sun
dark = (R < 10) & (G < 8) & (B < 10)
twigs = dark & (yy < 27) & ~((xx > 16) & (xx < 30)) & ~((yy > 13) & (xx < 20))
canopy = (leaf | twigs) & (yy < 27); crowns = leaf & (yy >= 27); pink = crowns & (B >= 9) & (G > 9)
still = ((xx >= 17) & (xx < 30)) | ((yy > 13) & (yy < 25) & (xx < 19)) | ((yy > 134) & (xx > 8) & (xx < 37)) | (dark & (yy >= 27) & (yy < 80))  # trunks and the stag, in front
leaves = (canopy | crowns) & ~still

# plant: its dots, its box, the piece of the film, how far it moves (dots), how freely every dot moves, mirrored or not
hold = np.hypot(xx - 23, (yy - 14) * 1.2)
PLANTS = [
    (canopy, (0, 160, 0, 28), (0, 120, 2, 40), 1.5, .35 + .65 * ramp(yy, 0, 20) * ramp(hold, 8, 40) + .25 * ramp(hold, 20, 60), False),
    (crowns & ~pink & (xx < 41), (0, 41, 33, 64), (0, 36, 14, 50), 1.0, ramp(np.hypot(xx - 16, yy - 66), 4, 26), False),
    (crowns & ~pink & (xx > 60) & (xx < 101), (60, 101, 37, 64), (56, 96, 22, 56), 1.1, ramp(np.hypot(xx - 82, yy - 60), 5, 20), False),
    (crowns & ~pink & (xx > 115), (115, 160, 30, 66), (84, 120, 8, 46), 1.2, ramp(np.hypot(xx - 141, yy - 60), 5, 26), False),
    (pink, (0, 160, 48, 72), (10, 110, 40, 66), .7, ramp(72 - yy, 0, 16), True)]
def size(g): a = S[1:17, g[2]:g[3], g[0]:g[1]]; return float(np.median(np.sqrt((np.abs(a) ** 2).sum((0, 3)) / 2)))
def field(box, g, t, flip=False):  # how the piece g of the film moves at the time t (0 to 1), stretched over the box
    x0, x1, y0, y1 = box; gx0, gx1, gy0, gy1 = g; u = (xx - x0) / (x1 - x0); u = 1 - u if flip else u
    mx = gx0 + u * (gx1 - gx0); my = gy0 + (yy - y0) / (y1 - y0) * (gy1 - gy0)
    w = np.exp(2j * np.pi * np.arange(1, 17) * t).astype(np.complex64); f = np.tensordot(w, S[1:17], (0, 0)).real.astype(np.float32)
    return np.dstack([cv2.remap(f[..., q], mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) for q in (0, 1)]) * (-1 if flip else 1, 1)
def motion(t):
    F = np.zeros((H, W, 2), np.float32)
    for m, box, g, amp, free, flip in PLANTS:
        f = field(box, g, t, flip) / size(g) * amp; l = np.hypot(f[..., 0], f[..., 1])[..., None]; f = f / (1 + l / 4.5) * free[..., None]
        near = cv2.dilate(m.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0; F[near] = np.where((np.abs(F[near]).sum(-1) == 0)[..., None], f[near], F[near])
    g = field((0, 160, 100, 150), (0, 120, 10, 50), t)[..., 0] / size((0, 120, 10, 50))   # grass bends from its feet
    for top, foot, amp in ((112, 121, 1.3), (134, 144, 1.4)):
        b = (yy >= top) & (yy < foot); F[..., 0][b] = (np.clip(g, -2, 2) * amp * (np.maximum(foot - yy, 0) / (foot - top)) ** 1.3)[b]
    return F
def clumps(rng, n):  # little clumps of leaves: each goes to the next dot at its own moment, so nothing jumps as one block
    q = rng.random((n, 2)) * (H, W); near = np.full((H, W), 1e9); o = np.zeros((H, W, 2)); v = rng.random((n, 2)) - .5
    for i in range(n): e = (yy - q[i, 0]) ** 2 + (xx - q[i, 1]) ** 2; m = e < near; near[m] = e[m]; o[m] = v[i]
    return o
rng = np.random.default_rng(4); LATE = np.where((yy < 27)[..., None], clumps(rng, 1500), clumps(rng, 2300)); blades = rng.random(80) - .5
g = yy >= 100; LATE[g] = np.stack([blades[(xx[g] / 2).astype(int)], 0 * xx[g]], -1)
def behind(p):  # the picture without its leaves: every leaf dot gets the color of the open dots around it
    m = (~leaves & ~still & (yy < 80)).astype(np.float32); q = p.astype(np.float32); o = q.copy(); done = ~leaves
    for s in (1.5, 3, 6, 14):
        w = cv2.GaussianBlur(m, (0, 0), s); v = cv2.GaussianBlur(q * m[..., None], (0, 0), s); k = ~done & (w > .03); o[k] = (v / np.maximum(w, 1e-6)[..., None])[k]; done |= k
    return o
def moved_picture(p, b, F):
    A = F + LATE * np.minimum(1, np.abs(F).sum(-1, keepdims=True) * 2)
    sx = np.rint(xx - A[..., 0]).astype(int).clip(0, W - 1); sy = np.rint(yy - A[..., 1]).astype(int).clip(0, H - 1)
    o = np.where(leaves[..., None], b, p); o = np.where(leaves[sy, sx][..., None], p[sy, sx], o)
    s = ((yy >= 112) & (yy < 121) | (yy >= 134)) & ~still & ~still[sy, sx]; o[s] = p[sy, sx][s]; o[still] = p[still]; return o

def baked(g):  # a set of tiles as it is: dots (0 to 3), and the four colors every dot can choose from, for each hour
    t = np.fromfile(BAKED + f'{g}.tiles', np.uint8); l = np.fromfile(BAKED + f'{g}.looks', np.uint8).view('<u2').reshape(-1, 73, 16)
    b = np.unpackbits(t[:5760].reshape(18, 20, 8, 2), axis=3).reshape(18, 20, 8, 2, 8); d = (b[:, :, :, 0] | b[:, :, :, 1] << 1).transpose(0, 2, 1, 3).reshape(H, W)
    A = np.repeat(np.repeat(t[5760:].reshape(18, 20), 8, 0), 8, 1); s = np.zeros((H, 2), int)
    for y in range(H):
        for q in (0, 1): k = y >> 1; k = k if q == (k & 1) else k - 1; s[y, q] = max(0, k + 1)   # which of the 73 groups of colors is there on line y
    st = s[np.arange(H)[:, None], A >> 2]; C = l[:, st[..., None], (A & 3)[..., None] * 4 + np.arange(4)]
    return d, np.stack([(C >> 5 * k & 31) / 31. for k in range(3)], -1).astype(np.float32)
def lit_hours(g):
    o = []
    for h in range(g * 16, min(255, g * 16 + 16)):
        px, mark, air, _ = D[h]
        if h == g * 16: light(px, mark, air)   # the light needs a picture to settle
        o.append(light(px, mark, air).astype(np.float32) * 255 / 63)
    return o
@njit(cache=True, fastmath=True)
def dbs(T,C,dots,go,was,K,R,mu,nu,sweeps):
    # T: H,W,Q target, C: H,W,4,Q colors in the same few directions. E: blurred error. go: dots that may change. was: dots before; nu: how much a change has to be worth
    H,W,Q=T.shape; E=np.zeros((H,W,Q),np.float32); r=np.zeros((H,W,Q),np.float32); n=2*R+1; c0=K[R,R]
    for y in range(H):
        for x in range(W):
            for q in range(Q): r[y,x,q]=C[y,x,dots[y,x],q]-T[y,x,q]
    for y in range(H):
        for x in range(W):
            for j in range(-R,R+1):
                for i in range(-R,R+1):
                    b=y+j; a=x+i
                    if 0<=b<H and 0<=a<W:
                        w=K[j+R,i+R]
                        for q in range(Q): E[y,x,q]+=w*r[b,a,q]
    for s in range(sweeps):
        ch=0
        for y in range(H):
            for x in range(W):
                if not go[y,x]: continue
                o=dots[y,x]; best=0.; bk=o
                for k in range(4):
                    if k==o: continue
                    e=0.
                    for q in range(Q):
                        d=C[y,x,k,q]-C[y,x,o,q]; e+=d*(2*E[y,x,q]+c0*d)+mu*(d*(2*r[y,x,q]+d))
                    if k!=was[y,x] and o==was[y,x]: e+=nu[y,x]
                    elif k==was[y,x]: e-=nu[y,x]
                    if e<best-1e-7: best=e; bk=k
                if bk!=o:
                    ch+=1; dots[y,x]=bk
                    for q in range(Q): 
                        d=C[y,x,bk,q]-C[y,x,o,q]; r[y,x,q]+=d
                        for j in range(-R,R+1):
                            b=y+j
                            if 0<=b<H:
                                for i in range(-R,R+1):
                                    a=x+i
                                    if 0<=a<W: E[b,a,q]+=K[j+R,i+R]*d
        if ch<6: break
    return ch
def wind(g, Q=6):
    d, C = baked(g); lit = lit_hours(g); K = len(lit); pics = [(p, behind(p)) for p in lit]; j = np.arange(-3, 4); blur = np.exp(-(j[:, None] ** 2 + j ** 2) / (4 * 1.3 ** 2)); blur = (blur / blur.sum()).astype(np.float32)
    go_tiles = np.isin((yy // 8).astype(int), ROWS)
    # 16 hours of 3 colors are 48 numbers for a dot. 6 mixtures of them hold nearly everything, and make the search quick
    T0 = np.stack(lit) / 255 * EYE; X = T0[:, ::3, ::3].transpose(1, 2, 0, 3).reshape(-1, K * 3); mean = X.mean(0); V = np.linalg.svd(X - mean, full_matrices=False)[2][:Q].T.astype(np.float32)
    small = lambda a, *n: ((a.reshape(*n, K * 3) - mean) @ V / np.sqrt(K)).astype(np.float32)
    Cq = small((C * EYE).transpose(1, 2, 3, 0, 4), H, W, 4); T0 = small(T0.transpose(1, 2, 0, 3).astype(np.float32), H, W); out = []
    was = ((np.take_along_axis(Cq, d[..., None, None].astype(int).repeat(Q, -1), 2)[:, :, 0] - T0) ** 2).sum(-1)
    for t in range(N):
        F = motion(t / N); T = small((np.stack([moved_picture(p, b, F) for p, b in pics]) / 255 * EYE).transpose(1, 2, 0, 3).astype(np.float32), H, W)
        moved = ((T - T0) ** 2).sum(-1) > 2e-4; err = ((Cq - T[:, :, None]) ** 2).sum(-1); lost = moved & (err.min(-1) > np.maximum(.02, 1.5 * was))
        go = (cv2.dilate(moved.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0) & go_tiles & ~lost
        o = d.copy(); k = go & moved; o[k] = err.argmin(-1)[k]; dbs(T, Cq, o, go, d, blur, 3, .08, np.where(moved, 0, .004).astype(np.float32), 6); out.append(o)
    return np.stack(out)
if __name__ == '__main__':
    if len(sys.argv) < 2:   # two at a time
        for a in range(0, 16, 2):
            if any([p.wait() for p in [subprocess.Popen([sys.executable, __file__, str(g)]) for g in (a, a + 1)]]): sys.exit(1)
    else:
        g = int(sys.argv[1]); f = wind(g); b = np.stack([f & 1, f >> 1], -1).reshape(N, 18, 8, 20, 8, 2).transpose(0, 1, 3, 2, 5, 4)
        os.makedirs(OUT, exist_ok=True); np.packbits(b.astype(np.uint8), axis=-1)[..., 0][:, ROWS].tofile(OUT + f'{g}.wind'); print('set', g, 'done', flush=True)
