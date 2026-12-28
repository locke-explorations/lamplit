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

1. For a single palette table, resolve the tile map, bank,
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
motion can put unrelated objects at the same coordinate. The helper
neither schedules palette transfers nor estimates scanline timing.

## When an upload changes a slot partway down the picture

A wall crosses two rows that use different words for the same hardware slot.
Checking the two halves separately misses this edge. Conversely, a color
shared by sky and ground needs a single answer. Supply a map for each band.

```js
const { joins } = require('./index.js');
const words = Array.from({length: 33}, (_, i) => 100 + i);
words[32] = words[3];                   // wall originally one shade
const top = Array.from({length: 32}, (_, i) => i);
const bottom = top.slice();
bottom[3] = 32;                         // other slots still share their words
const m = joins({
  base: words, width: 2, frames: [Uint8Array.of(3, 3, 3, 3)], transitions: [],
  bands: [{y: 0, words: top}, {y: 1, words: bottom}]
});
const evening = words.slice();
evening[32] = 80;
evening[7] = 900;                       // used in a different picture
console.log(m.inspect(evening).counts.down); // 2
const weights = m.usage.slice();
weights[32] = 0;                        // prefer the upper wall's evening color
for (const change of m.corrections(evening, weights)) {
  evening[change.word] = change.after;
}
console.log(m.inspect(evening).ok, evening[7]); // true 900
```

With `bands`, pass 1 to 256 RGB555 words. Each map has exactly 32 word indices
in hardware slot order. Start at row zero and list changes in increasing row
order. A map applies from that row through the row before the next change.
The maps must apply to every pose. Supply the first row that actually uses the
new word. Staggered uploads can require several maps.

Frames still contain slots 0 to 31. Locks, weights, reported edges and
edits now refer to the underlying **word indices**. A lock keeps the source
color. A zero weight gives other members of a joined group the deciding vote.
With either input format, `corrections(target, weights)` returns only the
changed words used here or explicitly locked, in word order. Use these edits
when other pictures share the table. A complete `fit` keeps the original
source values of zero-weight groups, even outside the visible area.
Always check every other use of a changed word.
