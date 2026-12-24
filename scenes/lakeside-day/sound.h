#include <stdint.h>
extern uint8_t hour;
extern int8_t hour_step;
void music_init(void);
void music_tick(void); // once every refresh
