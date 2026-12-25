#!/bin/sh
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
# builds game.gbc from the lanterns, and lake.gbc from the lake scene if node ../make.js ../lake/scene.json ../lake/out has run
set -e
cd "$(dirname "$0")"
build() {
rgbasm $3 -I ../$1/out/ -o game.o game.asm
rgblink -o $2 game.o
rgbfix -C -v -m MBC5 -p 0 -t GLOWGAME $2
rm game.o
}
build lanterns game.gbc ""
if [ -f ../lake/out/scene.lake ]; then build lake lake.gbc "-D GLOW_LAKE=80"; fi
