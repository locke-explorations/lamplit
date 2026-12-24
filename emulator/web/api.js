/* SPDX-License-Identifier: MIT */
/* Copyright (C) 2026 locke-explorations */
/* createLightCore() gives a promise of a function that makes consoles:

     const core = await createLightCore()
     const gb = core({light: true})        // light: false is an ordinary Game Boy Color
     gb.load(romBytes)                     // a Uint8Array with the .gbc file
     gb.setKeys(core.A | core.RIGHT)
     gb.frame()                            // runs to the end of the next picture
     context.putImageData(new ImageData(gb.lit(), 160, 144), 0, 0)

   Arrays are copies unless it says "view": a view is only good until the next call. */
function createLightCore() {
  return createLightModule().then(M => {
    const u8 = (at, n) => new Uint8Array(M.HEAPU8.buffer, at, n)
    const pass = (bytes, use) => { const at = M._malloc(bytes.length); u8(at, bytes.length).set(bytes); const r = use(at, bytes.length); M._free(at); return r }
    const PIXELS = 160 * 144, MEMORY = {vram: 0, io: 1, oam: 2, backgroundPalettes: 3, spritePalettes: 4, rom: 5}

    class Console {
      constructor({light = true, sampleRate = 48000} = {}) { this.light = light; this.at = M._lc_new(light, sampleRate) }
      free() { M._lc_free(this.at); this.at = 0 }

      /* seed: two consoles loaded with the same number start with the same leftovers in memory */
      load(rom, seed) { if (seed != null) M._lc_seed(seed); pass(rom, (at, n) => M._lc_load(this.at, at, n)) }
      reset() { M._lc_reset(this.at) }
      setKeys(mask) { M._lc_keys(this.at, mask) }
      /* What ended it: 0 a picture, 1 or 2 the screen is off, 3 the screen keeps the picture it had */
      frame() { return M._lc_frame(this.at) }

      /* RGBA, 160x144. screen() is what the console shows: lit when the light is on */
      screen() { return new Uint8ClampedArray(M.HEAPU8.buffer, M._lc_screen(this.at), PIXELS * 4) } // view
      lit() { return new Uint8ClampedArray(this.screen()) }
      plain() {
        const px = this.pixels(), out = new Uint8ClampedArray(PIXELS * 4)
        for (let i = 0; i < PIXELS; i++) {
          const c = px[i], wide = v => v << 3 | v >> 2
          out[i * 4] = wide(c & 31); out[i * 4 + 1] = wide(c >> 5 & 31); out[i * 4 + 2] = wide(c >> 10); out[i * 4 + 3] = 255
        }
        return out
      }
      isLit() { return !!M._lc_is_lit(this.at) }

      /* The picture before the light: 15-bit colors, and for each pixel the palette color it came from:
         background palette * 4 + color, plus 32 for a sprite, plus 64 if attribute bit 4 is set */
      pixels() { return new Uint16Array(M.HEAPU8.buffer, M._lc_pixels(this.at), PIXELS).slice() }
      labels() { return u8(M._lc_labels(this.at), PIXELS).slice() }

      /* The 132-byte light table in use (addresses 40 to C3). setTable(bytes) takes 132 or 68 bytes and replaces the
         game's own. setTable(null) gives it back */
      getTable() { return u8(M._lc_table(this.at), 132).slice() }
      setTable(table) {
        if (!table) { M._lc_set_table(this.at, 0, 0); return }
        if (!pass(table, (at, n) => M._lc_set_table(this.at, at, n))) throw new Error('A light table has 132 or 68 bytes, this has ' + table.length)
      }
      /* The picture on show again with the present table and the light settled. The game does not move on */
      relight() { return new Uint8ClampedArray(M.HEAPU8.buffer, M._lc_settle(this.at), PIXELS * 4).slice() }

      /* memory('vram') has both banks: address - 0x8000 + bank * 0x2000 */
      memory(name) {
        const n = M._malloc(4), at = M._lc_memory(this.at, MEMORY[name], n), size = M.HEAPU32[n >> 2]
        M._free(n)
        return u8(at, size).slice()
      }
      /* The 64 colors in palette memory, 15 bits each: background 0-31, sprites 32-63 */
      palettes() {
        const both = [...this.memory('backgroundPalettes'), ...this.memory('spritePalettes')]
        return Uint16Array.from({length: 64}, (_, i) => (both[i * 2] | both[i * 2 + 1] << 8) & 0x7fff)
      }
      vram(bank, address) { return this.memory('vram')[address - 0x8000 + bank * 0x2000] }
      io(address) { return this.memory('io')[address & 0x7f] }

      sound() { const at = M._lc_sound(this.at), n = M._lc_sounds(this.at); return new Float32Array(M.HEAPU8.buffer, at, n * 2) } // view, left and right in turn
      saveState() { const n = M._lc_state_size(this.at), at = M._malloc(n); M._lc_save_state(this.at, at); const r = u8(at, n).slice(); M._free(at); return r }
      loadState(bytes) { return pass(bytes, (at, n) => M._lc_load_state(this.at, at, n)) == 0 }
      battery() { const n = M._lc_battery_size(this.at); if (!n) return null; const at = M._malloc(n); M._lc_save_battery(this.at, at, n); const r = u8(at, n).slice(); M._free(at); return r }
      setBattery(bytes) { pass(bytes, (at, n) => M._lc_load_battery(this.at, at, n)) }
    }
    /* The light alone, without a console: 160x144 15-bit colors, 160x144 labels and a table in, RGBA with the light settled out */
    const render = (colors, labels, table) => {
      const at = M._malloc(PIXELS * 3 + table.length)
      new Uint16Array(M.HEAPU8.buffer, at, PIXELS).set(colors)
      u8(at + PIXELS * 2, PIXELS).set(labels)
      u8(at + PIXELS * 3, table.length).set(table)
      const out = M._lc_render(at, at + PIXELS * 2, at + PIXELS * 3, table.length)
      M._free(at)
      if (!out) throw new Error('A light table has 132 or 68 bytes, this has ' + table.length)
      return new Uint8ClampedArray(M.HEAPU8.buffer, out, PIXELS * 4).slice()
    }
    return Object.assign(options => new Console(options), {render, RIGHT: 1, LEFT: 2, UP: 4, DOWN: 8, A: 16, B: 32, SELECT: 64, START: 128})
  })
}
if (typeof module != 'undefined') module.exports = createLightCore
