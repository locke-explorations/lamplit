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
    const alloc = n => { const at = M._malloc(n); if (!at && n) throw new Error('Out of memory'); return at }
    const pass = (bytes, use) => {
      const at = alloc(bytes.length)
      try { u8(at, bytes.length).set(bytes); return use(at, bytes.length) }
      finally { M._free(at) }
    }
    const live = gb => { if (!gb.at) throw new Error('Console was freed'); return gb.at }
    const PIXELS = 160 * 144, MEMORY = Object.assign(Object.create(null), {vram: 0, io: 1, oam: 2, backgroundPalettes: 3, spritePalettes: 4, rom: 5})

    class Console {
      constructor({light = true, sampleRate = 48000} = {}) {
        this.light = !!light
        this.at = M._lc_new(this.light, sampleRate)
        if (!this.at) throw new Error('Could not create emulator')
      }
      free() { if (!this.at) return; M._lc_free(this.at); this.at = 0 }

      /* seed: two consoles loaded with the same number start with the same leftovers in memory */
      load(rom, seed) { const at0 = live(this); if (seed != null) M._lc_seed(seed); pass(rom, (at, n) => M._lc_load(at0, at, n)) }
      reset() { M._lc_reset(live(this)) }
      setKeys(mask) { M._lc_keys(live(this), mask) }
      /* What ended it: 0 a picture, 1 or 2 the screen is off, 3 the screen keeps the picture it had */
      frame() { return M._lc_frame(live(this)) }

      /* RGBA, 160x144. screen() is what the console shows: lit when the light is on */
      screen() { const at = M._lc_screen(live(this)); return at ? new Uint8ClampedArray(M.HEAPU8.buffer, at, PIXELS * 4) : null } // view
      lit() { const s = this.screen(); return s ? new Uint8ClampedArray(s) : null }
      plain() {
        if (!this.light) return this.lit()
        const px = this.pixels()
        if (!px) return null
        const out = new Uint8ClampedArray(PIXELS * 4)
        for (let i = 0; i < PIXELS; i++) {
          const c = px[i], wide = v => v << 3 | v >> 2
          out[i * 4] = wide(c & 31); out[i * 4 + 1] = wide(c >> 5 & 31); out[i * 4 + 2] = wide(c >> 10); out[i * 4 + 3] = 255
        }
        return out
      }
      isLit() { return !!M._lc_is_lit(live(this)) }

      /* The picture before the light: 15-bit colors, and for each pixel the palette color it came from:
         background palette * 4 + color, plus 32 for a sprite, plus 64 if attribute bit 4 is set */
      pixels() { const at = this.light ? M._lc_pixels(live(this)) : (live(this), 0); return at ? new Uint16Array(M.HEAPU8.buffer, at, PIXELS).slice() : null }
      labels() { const at = this.light ? M._lc_labels(live(this)) : (live(this), 0); return at ? u8(at, PIXELS).slice() : null }

      /* The 132-byte light table in use (addresses 40 to C3). setTable(bytes) takes 132 or 68 bytes and replaces the
         game's own. setTable(null) gives it back */
      getTable() { const at = this.light ? M._lc_table(live(this)) : (live(this), 0); return at ? u8(at, 132).slice() : null }
      setTable(table) {
        const at0 = live(this)
        if (!table) { M._lc_set_table(at0, 0, 0); return }
        if (!pass(table, (at, n) => M._lc_set_table(at0, at, n))) throw new Error('A light table has 132 or 68 bytes, this has ' + table.length)
      }
      /* The picture on show again with the present table and the light settled. The game does not move on */
      relight() { const at = this.light ? M._lc_settle(live(this)) : (live(this), 0); return at ? new Uint8ClampedArray(M.HEAPU8.buffer, at, PIXELS * 4).slice() : null }

      /* memory('vram') has both banks: address - 0x8000 + bank * 0x2000 */
      memory(name) {
        const at0 = live(this), kind = MEMORY[name]
        if (kind === undefined) throw new Error('Unknown memory: ' + name)
        const n = alloc(4)
        try {
          const at = M._lc_memory(at0, kind, n), size = M.HEAPU32[n >> 2]
          return at ? u8(at, size).slice() : new Uint8Array(0)
        } finally {
          M._free(n)
        }
      }
      /* The 64 colors in palette memory, 15 bits each: background 0-31, sprites 32-63 */
      palettes() {
        const both = [...this.memory('backgroundPalettes'), ...this.memory('spritePalettes')]
        return Uint16Array.from({length: 64}, (_, i) => (both[i * 2] | both[i * 2 + 1] << 8) & 0x7fff)
      }
      vram(bank, address) { return this.memory('vram')[address - 0x8000 + bank * 0x2000] }
      io(address) { return this.memory('io')[address & 0x7f] }

      sound() { const at0 = live(this), at = M._lc_sound(at0), n = M._lc_sounds(at0); return at ? new Float32Array(M.HEAPU8.buffer, at, n * 2) : new Float32Array(0) } // view, left and right in turn
      saveState() {
        const at0 = live(this), n = M._lc_state_size(at0), at = alloc(n)
        try { M._lc_save_state(at0, at); return u8(at, n).slice() }
        finally { M._free(at) }
      }
      loadState(bytes) { const at0 = live(this); return pass(bytes, (at, n) => M._lc_load_state(at0, at, n)) == 0 }
      battery() {
        const at0 = live(this), n = M._lc_battery_size(at0); if (!n) return null
        const at = alloc(n)
        try { M._lc_save_battery(at0, at, n); return u8(at, n).slice() }
        finally { M._free(at) }
      }
      setBattery(bytes) { const at0 = live(this); pass(bytes, (at, n) => M._lc_load_battery(at0, at, n)) }
    }
    /* The light alone, without a console: 160x144 15-bit colors, 160x144 labels and a table in, RGBA with the light settled out */
    const render = (colors, labels, table) => {
      if (!colors || colors.length !== PIXELS) throw new Error('Expected ' + PIXELS + ' colors, got ' + (colors ? colors.length : colors))
      if (!labels || labels.length !== PIXELS) throw new Error('Expected ' + PIXELS + ' labels, got ' + (labels ? labels.length : labels))
      const at = alloc(PIXELS * 3 + table.length)
      let out
      try {
        new Uint16Array(M.HEAPU8.buffer, at, PIXELS).set(colors)
        u8(at + PIXELS * 2, PIXELS).set(labels)
        u8(at + PIXELS * 3, table.length).set(table)
        out = M._lc_render(at, at + PIXELS * 2, at + PIXELS * 3, table.length)
      } finally {
        M._free(at)
      }
      if (!out) throw new Error('A light table has 132 or 68 bytes, this has ' + table.length)
      return new Uint8ClampedArray(M.HEAPU8.buffer, out, PIXELS * 4).slice()
    }
    return Object.assign(options => new Console(options), {render, RIGHT: 1, LEFT: 2, UP: 4, DOWN: 8, A: 16, B: 32, SELECT: 64, START: 128})
  })
}
if (typeof module != 'undefined') module.exports = createLightCore
