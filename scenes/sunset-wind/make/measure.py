# SPDX-License-Identifier: GPL-3.0-only
# How a real branch moves in the wind: motion.npy from a film. python3 measure.py film.mp4
# As in "Generative Image Dynamics" (Li, Tucker, Snavely, Holynski, CVPR 2024): the motion of every point from ONE still picture to each later
# picture of the film (optical flow), then its Fourier transform over time. A few low frequencies hold nearly all of the motion of plants:
# the paper's "spectral volume". The paper trains a network that guesses such a volume for a photo. Here it is measured, and no network is used.
import sys, cv2, numpy as np
START, PICTURES = 120, 150
film = cv2.VideoCapture(sys.argv[1]); gray = []
while True:
    ok, f = film.read()
    if not ok: break
    gray.append(cv2.cvtColor(cv2.resize(f, (480, 272), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY))
flow = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); F = np.zeros((PICTURES, 68, 120, 2), np.float32); last = None
for t in range(1, PICTURES):
    last = flow.calc(gray[START], gray[START + t], last); F[t] = cv2.resize(last, (120, 68), interpolation=cv2.INTER_AREA)
S = np.fft.rfft(F - F.mean(0), axis=0)[:17] / PICTURES * 2
np.save('motion.npy', S.astype(np.complex64)); print('motion.npy: 16 frequencies for', S.shape[1:3], 'points')
