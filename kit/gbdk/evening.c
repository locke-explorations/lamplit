// evening.c: see evening.h. SPDX-License-Identifier: MIT
#include "light.h"
#include "evening.h"
static const uint8_t *evening_table, *evening_target;
static uint8_t evening_now[3];
void evening_hour(uint8_t hour) {
    hour &= 31;
    if (evening_table) evening_target = evening_table + 1 + hour + hour + hour;
}
void evening_start(const uint8_t *table, uint8_t hour) {
    uint8_t i;
    evening_table = 0;
    if (table[0] != 1 || !light_found()) return; // "Sky above a horizon" needs evening_sky.c, or no light part
    evening_table = table;
    evening_hour(hour);
    for (i = 0; i != 3; i++) evening_now[i] = evening_target[i];
}
void evening_frame(void) {
    uint8_t i;
    if (!evening_table) return;
    light_ambient(evening_now[0], evening_now[1], evening_now[2]);
    for (i = 0; i != 3; i++) {
        if (evening_now[i] < evening_target[i]) evening_now[i]++;
        else if (evening_now[i] > evening_target[i]) evening_now[i]--;
    }
}
void evening_stop(void) { evening_table = 0; }
