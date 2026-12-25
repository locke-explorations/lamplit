# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
# Needs RGBDS 1.0 or newer: https://rgbds.gbdev.io
# If it isn't on your PATH, say where it is:  make RGBDS=/path/to/rgbds/
RGBDS ?=
FLAGS = -I . -I ../art -I ../../rgbds

garden.gbc: main.asm garden_light.inc ../../rgbds/light.asm ../../rgbds/light.inc
	@command -v "$(RGBDS)rgbasm" >/dev/null || { echo 'rgbasm not found. Say where RGBDS is: make RGBDS=/path/to/rgbds/'; exit 1; }
	$(RGBDS)rgbasm $(FLAGS) -o main.o main.asm
	$(RGBDS)rgbasm $(FLAGS) -o light.o ../../rgbds/light.asm
	$(RGBDS)rgblink -o $@ main.o light.o
	$(RGBDS)rgbfix -v -C -p 0xFF -t GARDEN $@

clean:
	rm -f *.o garden.gbc
