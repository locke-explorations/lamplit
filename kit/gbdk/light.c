// light.c: the light part for GBDK.
// SPDX-License-Identifier: MIT
#include "light.h"

#define ADDR (*(volatile uint8_t *)0xFF78) // address in the light table. Reads 0x4C when the light part is there
#define DATA (*(volatile uint8_t *)0xFF79) // writes one byte and moves to the next address; reads 0x01 for format 1

uint8_t light_found(void) {
    if (ADDR != 0x4C) return 0;
    return DATA == 0x01;
}

// 4 bytes a turn, so that a whole table fits into one VBlank at normal speed
static void copy(const uint8_t *p, uint8_t fours) {
    do {
        DATA = *p++;
        DATA = *p++;
        DATA = *p++;
        DATA = *p++;
    } while (--fours);
}

uint8_t light_set(const light_table_t *table) {
    if (!light_found()) return 0;
    ADDR = 0x40;
    copy((const uint8_t *)table, sizeof(light_table_t) / 4);
    return 1;
}

uint8_t light_set_one(const uint8_t *table68) {
    if (!light_found()) return 0;
    ADDR = 0x80;
    copy(table68, 68 / 4);
    return 1;
}

void light_mark(uint8_t which, uint8_t mark) {
    if (!light_found()) return;
    ADDR = which;
    DATA = mark;
}

void light_ambient(uint8_t red, uint8_t green, uint8_t blue) {
    if (!light_found()) return;
    ADDR = 0xC0;
    DATA = red;
    DATA = green;
    DATA = blue;
}

void light_control(uint8_t control) {
    if (!light_found()) return;
    ADDR = 0xC3;
    DATA = control;
}

void light_off(void) {
    light_control(LIGHT_OFF_ONE);
}

void light_on(void) {
    light_control(LIGHT_ON);
}
