# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
# Needs GBDK-2020 4.2 or newer: https://github.com/gbdk-2020/gbdk-2020
# If it is not on your PATH, say where it is:  make GBDK_HOME=/path/to/gbdk
GBDK_HOME ?= $(or $(patsubst %/bin/lcc,%,$(shell command -v lcc 2>/dev/null)),../../../../../gbdk)
LCC = $(GBDK_HOME)/bin/lcc
KIT = ../../../gbdk
CODE = $(KIT)/light.c $(KIT)/effects.c $(KIT)/evening_sky.c

sunset.gbc: main.c $(wildcard *.h) $(CODE) $(wildcard ../art/*.bin)
	@test -x "$(LCC)" || { echo 'GBDK is not on your PATH or in $(GBDK_HOME). Say where it is: make GBDK_HOME=/path/to/gbdk'; exit 1; }
	$(LCC) -Wm-yC -Wm-yn"SUNSET" -Wf-I$(KIT) -Wf-Wp-I$(KIT) -o $@ main.c $(CODE)

clean:
	rm -f *.o *.lst *.map *.sym *.asm *.ihx *.noi sunset.gbc
