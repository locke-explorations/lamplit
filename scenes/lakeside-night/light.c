// light.c: the light part for GBDK.
// SPDX-License-Identifier: MIT
#include "light.h"

#define ADDR (*(volatile uint8_t *)0xFF78) // address in the light table. Reads 0x4C when the light part is there
#define DATA (*(volatile uint8_t *)0xFF79) // writes one byte and moves to the next address

#ifndef LIGHT_SMALL
uint8_t light_found(void) {
    return ADDR == 0x4C;
}
#endif

uint8_t light_set(const light_table_t *table) {
    const uint8_t *p = (const uint8_t *)table;
    uint8_t n = sizeof(light_table_t);
    ADDR = 0x40;
    do DATA = *p++; while (--n);
    return ADDR == 0x4C;
}

void light_mark(uint8_t which, uint8_t mark) {
    ADDR = which;
    DATA = mark;
}

#ifndef LIGHT_SMALL
void light_ambient(uint8_t red, uint8_t green, uint8_t blue) {
    ADDR = 0xC0;
    DATA = red;
    DATA = green;
    DATA = blue;
}
#endif

void light_off(void) {
    ADDR = 0xC3;
    DATA = 0;
}

void light_on(void) {
    ADDR = 0xC3;
    DATA = LIGHT_ON;
}
