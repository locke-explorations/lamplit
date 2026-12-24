// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
#include <stdint.h>
extern uint8_t hour;
#define music_row (*(volatile uint8_t *)0xCC41)     // which sixteenth of the bar is playing
#define music_left (*(volatile uint8_t *)0xCC40)    // and for how many more refreshes
void music_init(void);
void music_tick(void); // once every refresh
