// SPDX-License-Identifier: MIT
// Plays a song. Up and down turn the clock, otherwise the day goes by on its own and starts again.
#include <gb/cgb.h>
#include <gb/gb.h>
#include <stdint.h>

uint8_t hour;           // 0 is the start of the day, 255 the middle, then it goes back to 0
int8_t hour_step = 1;   // 1 on the way to 255, -1 on the way back

void music_init(void);
void music_tick(void);

void main(void) {
    uint16_t clock = 0;
    uint8_t keys;
    cpu_fast();
    DISPLAY_ON;
    music_init();
    for (;;) {
        vsync();
        music_tick();
        keys = joypad();
        if (keys & J_DOWN) {
            if (hour != 255) hour++;
            hour_step = (hour == 255) ? -1 : 1;
        } else if (keys & J_UP) {
            if (hour) hour--;
            hour_step = hour ? -1 : 1;
        } else {
            clock += 255;   // 255 hours in HALF_DAY pictures. build.py sets HALF_DAY to fit the song
            if (clock >= HALF_DAY) {
                clock -= HALF_DAY;
                hour += hour_step;
                if (hour == 255) hour_step = -1;
                else if (!hour) hour_step = 1;
            }
        }
    }
}
