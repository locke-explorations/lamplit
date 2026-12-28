# Recover a sprite slot with an unused color

A two-layer actor can cost six objects on a single scanline. Sometimes the
bottom layer has a spare opaque pen. Give it one accent color, move those
dots into the body, then fit the remaining accents into fewer objects.
The actor keeps its exact colors, even when an outfit changes at night.

This small Node tool works on 8×16 pairs before the final tile atlas is
packed. Run `node baked/sprite-stitch/test.js` from the repository root.
There is no extra dependency.

## Try a flag with a colored stripe

Run the following from this directory. The pole occupies the left edge of
one pair. An accent in a second pair can share the first pair.

```js
const { stitch } = require('./index.js');
const pair = () => ({x: 0, y: 0, data: new Uint8Array(32)});
const pole = pair(), stripe = pair();
for (let y = 0; y < 16; y++) pole.data[2 * y] = 0x80; // pen 1
stripe.data[1] = 0x7e;                                // pen 2
const day = Array(32).fill(0), evening = day.slice();
day[1] = evening[1] = 0x1084;
day[6] = 0x0dff;
evening[6] = 0x110f;
const fit = stitch({
  from: 6, to: 3, looks: [day, evening], otherTargets: [],
  poses: [{body: [pole], detail: [stripe], retire: [0]}]
});
console.log(fit.poses[0].moved, fit.poses[0].detail[0]); // 6 null
console.log(fit.looks[1][3] === evening[6]);              // true
```

## Input and output

- Each look contains 32 RGB555 words in object palette order. `from` and
  `to` index two different palettes using four times the palette number
  plus the pen. Pen zero stays transparent. Supply **every** look.
- Every body pair uses the destination palette. Every detail pair uses
  the source palette. Pass all poses that will be repacked together.
  Supply the other pairs using the destination palette as raw bytes in
  `otherTargets`. Pass an empty array explicitly if there are none.
  A single use of the destination pen vetoes the change.
- A pair contains integer actor-local `x` and `y` in the range −512 to
  512 and a 32-byte `Uint8Array` in native planar order. Use unflipped
  drawings with no overlapping opaque dots. Keep their priority and
  surrounding layers consistent. Mirror the complete result together.
- Pick one to six detail pairs. Each pose's `retire` names the zero-based
  detail indices to remove. Choose the ones crossing the busiest rows.
  Up to 40 input pairs per pose are accepted, including the body.
- The result includes new `looks` and one result per pose with `body`,
  `detail`, `moved` and `removed`. Empty entries in `detail` become
  `null`. **Omit or Y-hide them.** A transparent pair or a horizontally
  offscreen pair can still occupy one of the ten slots. Preserve the
  order of any remaining entries.

## How it fits

A matching accent moves only if a body rectangle can carry that dot.
The search keeps the Y origin of every retained detail pair. For the
leftmost uncovered dot it tries each distinct available vertical range,
sliding the pair right as far as that dot and the outer bounds permit.
No remaining dot lies to its left. The search backtracks if a later dot
cannot fit. A failed pose refuses the entire request.

## What to check in the game

This keeps the complete actor drawing equal with the supplied palettes.
It can change which objects win on a busy line. Inspect the actor and
neighboring objects under real priority, background masking and clipping.
Check the final X and Y offsets, flipped poses, palette uploads, fades and
other aliases of the original tiles. The tool cannot discover missing
callers or predict HBlank timing. Verify the actual ROM separately.

The synthetic test compares a four-look drawing in both orientations with
a small independent scanline model. A trailing raindrop returns, then
disappears again when a blank pair replaces the hidden slot. The other
fixture compares 640 layouts against all horizontal placements of two
surviving columns.
