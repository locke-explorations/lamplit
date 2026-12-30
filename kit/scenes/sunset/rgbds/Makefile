# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
# Needs RGBDS 1.0 or newer: https://rgbds.gbdev.io
# If it isn't on your PATH, say where it is:  make RGBDS=/path/to/rgbds/
RGBDS ?=
KIT = ../../../rgbds
FLAGS = -I . -I ../art -I $(KIT)
OBJECTS = main.o light.o effects.o evening.o

sunset.gbc: $(OBJECTS)
	$(RGBDS)rgblink -o $@ $(OBJECTS)
	$(RGBDS)rgbfix -v -C -p 0xFF -t "SUNSET" $@
main.o: main.asm $(wildcard *.inc) $(wildcard $(KIT)/*.inc) $(wildcard ../art/*.bin)
	@command -v "$(RGBDS)rgbasm" >/dev/null || { echo 'rgbasm not found. Say where RGBDS is: make RGBDS=/path/to/rgbds/'; exit 1; }
	$(RGBDS)rgbasm $(FLAGS) -o $@ main.asm
%.o: $(KIT)/%.asm $(wildcard $(KIT)/*.inc)
	$(RGBDS)rgbasm $(FLAGS) -o $@ $<

clean:
	rm -f *.o sunset.gbc
