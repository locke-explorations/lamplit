// SPDX-License-Identifier: GPL-3.0-only
// The light part from emulator/core as a library for Python: one lit picture from colors, marks and the air's light on every line.
// add: extra light for each of the 80 x 72 cells (1024 = full), or 0
#include "../../../emulator/core/light.c"
light_t *mk(void) { return light_new(); }
void lit(light_t *l, const uint16_t *px, const uint8_t *mark, const uint8_t *amb, const uint16_t *add, uint8_t *out) {
  l->table[LIGHT_CONTROL - LIGHT_FIRST] = 3; memcpy(l->px, px, 46080); memcpy(l->mark, mark, 23040);
  collect(l);
  if (add) for (int y = 0; y < CH; y++) for (int x = 0; x < CW; x++) {
    const uint16_t *a = add + (y * CW + x) * 3;
    uint32_t r = clip16(l->cells[y].r[x] + a[0]), g = clip16(l->cells[y].g[x] + a[1]), b = clip16(l->cells[y].b[x] + a[2]);
    ROUND_RAY(r, g, b, l->cells[y].r[x], l->cells[y].g[x], l->cells[y].b[x]);
  }
  l->stage = 0; run_stages(l, STAGES);
  for (int y = 0; y < 144; y++) { memcpy(l->table + (LIGHT_AMBIENT - LIGHT_FIRST), amb + y * 3, 3); compose(l, &l->next, l->mark, y * 160, y * 160 + 160, out); }
}
