# Keep the paint joined through a color change

A painted branch crosses a tile edge using two background palettes. Both
greens agree in daylight. Change just one at dusk and an 8×8 square appears.
The same effect can flash when an animation swaps in a new palette slot.

This Node helper finds those joins using the pictures that actually appear.
It can also propose a joined RGB555 palette. An isolated patch of the same
green remains free to take a different color.

## Try a crossing

Run `node baked/ink-joins/test.js` from the project root. The tests include
an independent search over the 32 possible values of each color channel.
From this directory, try the small example below in Node 18 or later.

```js
const { joins } = require('./index.js');
const base = Array.from({length: 32}, (_, i) => 100 + i);
base[1] = base[5] = base[9] = base[13] = 0x3312;
const a = Uint8Array.of(1, 1, 1, 1, 1, 1, 1, 1, 5, 5, 2, 13);
const b = Uint8Array.of(1, 1, 1, 1, 1, 1, 1, 9, 9, 5, 2, 13);
const m = joins({width: 12, frames: [a, b], base, transitions: [[0, 1]]});
const dusk = base.slice();
dusk[1] = 0x1131;
dusk[5] = 0x1151;
dusk[9] = 0x1171;
dusk[13] = 0x3313;
console.log(m.inspect(dusk).counts); // { across: 3, down: 0, corner: 0, time: 2 }
const fixed = m.fit(dusk);
console.log(m.inspect(fixed).ok, fixed[13] === dusk[13]); // true true
```

## Give the tool real joins

1. Take a region with one stable source palette. Resolve the tile map, bank,
   flips and attributes for every pose. Store each visible background pixel
   as **4 × palette number + pen**, from 0 to 31. Use equal-sized row-major
   Uint8Arrays. A screenshot alone cannot recover which ink was used.
2. Pass `base` as 32 RGB555 integers, `width` in pixels and all `frames`.
   For `transitions`, list undirected pairs of pose indices, including the
   loop join. A pair checks the same coordinate in the two frames. Use
   `[]` for spatial checks alone. Exclude deliberate cuts. Add
   `corners: true` for diagonal contacts or `locks: [1, 7]` to protect slots.
3. Inspect `classes` for connected groups and `edges` for direct evidence.
   Each edge counts neighboring pairs and pose swaps that shared a color.
   Each first witness is `[frame, x, y, target]` starting at zero. For a
   neighbor, target is its linear pixel index. For a swap it is the other
   frame number. Counts measure contacts. A pixel can take part in several.
4. Use `inspect(next)` to see conflicts and protected slots that moved.
   Review the drawing by eye or call `fit(next, weights)` to propose a fix.
   By default the weights are slot use counts across all poses. Custom
   weights are 32 integers from 0 through 2⁴⁰ − 1. Locked groups and groups
   with zero total weight keep their original color. Other groups minimize
   weighted squared RGB555 error per channel, rounding ties upward.

Check the result with the actual player. Review new color collisions, detail
and contrast separately. A missing pose can hide a join, and intentional
motion can put unrelated objects at the same coordinate. Split a picture at
raster palette changes and review those boundaries separately. The helper
neither schedules palette transfers nor estimates scanline timing.
