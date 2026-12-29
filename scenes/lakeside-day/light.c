// light.c: the light part for GBDK.
// SPDX-License-Identifier: MIT
#include "light.h"

#define ADDR (*(volatile uint8_t *)0xFF78) // address in the light table. Reads 0x4C when the light part is there
#define DATA (*(volatile uint8_t *)0xFF79) // writes one byte and moves to the next address; reads 0x01 for format 1

uint8_t light_found(void) {
    if (ADDR != 0x4C) return 0;
    return DATA == 0x01;
}

uint8_t light_set(const light_table_t *table) {
    const uint8_t *p;
    uint8_t n, ctrl;
    if (!light_found()) return 0;
    ctrl = table->control;
    ADDR = 0xC3;
    DATA = ctrl & 0x02; // turn bit 0 off while staging; preserve target bit 1
    ADDR = 0x40;
    p = (const uint8_t *)table;
    n = sizeof(light_table_t) - 1;
    do DATA = *p++; while (--n);
    DATA = ctrl; // address is now 0xC3
    return 1;
}

uint8_t light_set_one(const uint8_t *table68) {
    const uint8_t *p;
    uint8_t n;
    if (!light_found()) return 0;
    ADDR = 0xC3;
    DATA = 0x00; // clear bits 0 and 1 before staging one-set table
    ADDR = 0x80;
    p = table68;
    n = 68;
    do DATA = *p++; while (--n);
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
