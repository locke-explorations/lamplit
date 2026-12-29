// lamplit_live.h: real-time Lamplit format-1 hardware light wrapper for GB Studio 4.3.3.
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
//
// On a stock Game Boy Color ($FF78 != $4C) or unsupported format ($FF79 != $01),
// every function returns 0 and performs ZERO writes to $FF78 or $FF79.
//
// Call from the main thread/VM scripts only (never split a table write between
// main code and an interrupt handler).

#ifndef LAMPLIT_LIVE_H
#define LAMPLIT_LIVE_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

// Hardware register addresses (GBC unused I/O space)
#define LAMPLIT_LIVE_ADDR_REG      0xFF78u
#define LAMPLIT_LIVE_DATA_REG      0xFF79u

// Presence and format identifiers (SPEC.md section 1)
#define LAMPLIT_LIVE_PRESENT       0x4Cu
#define LAMPLIT_LIVE_FORMAT        0x01u

// Table address ranges (SPEC.md section 2)
#define LAMPLIT_LIVE_FIRST         0x40u
#define LAMPLIT_LIVE_SECOND_BKG    0x40u
#define LAMPLIT_LIVE_SECOND_SPRITE 0x60u
#define LAMPLIT_LIVE_FIRST_BKG     0x80u
#define LAMPLIT_LIVE_FIRST_SPRITE  0xA0u
#define LAMPLIT_LIVE_MARK_LAST     0xBFu
#define LAMPLIT_LIVE_AMBIENT       0xC0u
#define LAMPLIT_LIVE_CONTROL       0xC3u

#define LAMPLIT_LIVE_TABLE_SIZE    132u
#define LAMPLIT_LIVE_ONE_SET_SIZE  68u

// Mark encoding
#define LAMPLIT_LIVE_GLOW(n)       ((uint8_t)(((n) & 0x0Fu) << 4))
#define LAMPLIT_LIVE_COVER(n)      ((uint8_t)((n) & 0x0Fu))
#define LAMPLIT_LIVE_PLAIN         0x0Fu
#define LAMPLIT_LIVE_SECOND_ATTR   0x10u

// Palette mark address helpers (first set; subtract 0x40 for second set)
#define LAMPLIT_LIVE_BKG(pal, col)       ((uint8_t)(LAMPLIT_LIVE_FIRST_BKG + (((pal) & 7u) << 2) + ((col) & 3u)))
#define LAMPLIT_LIVE_SPRITE(pal, col)    ((uint8_t)(LAMPLIT_LIVE_FIRST_SPRITE + (((pal) & 7u) << 2) + ((col) & 3u)))
#define LAMPLIT_LIVE_SECOND_MARKS        (-0x40)

// Explicit $C3 control modes (prevents clearing bit 1 when pausing a two-set scene)
#define LAMPLIT_LIVE_CTRL_OFF_ONE  0x00u
#define LAMPLIT_LIVE_CTRL_ON_ONE   0x01u
#define LAMPLIT_LIVE_CTRL_OFF_TWO  0x02u
#define LAMPLIT_LIVE_CTRL_ON_TWO   0x03u

// C API (returns 1 on success when format-1 hardware is present, 0 with zero writes otherwise)
uint8_t lamplit_live_found(void);
uint8_t lamplit_live_set_table(const uint8_t *table132);
uint8_t lamplit_live_set_one(const uint8_t *table68);
uint8_t lamplit_live_set_mark(uint8_t addr, uint8_t mark);
uint8_t lamplit_live_set_ambient(uint8_t r, uint8_t g, uint8_t b);
uint8_t lamplit_live_set_control(uint8_t ctrl);

#ifdef __cplusplus
}
#endif

#endif
