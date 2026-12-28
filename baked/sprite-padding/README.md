# Repack the empty rows of an 8×16 sprite

An object can cost a scanline slot even where its drawing is transparent.
Moving its rectangle up one pixel and shifting the ink down one row inside
the tile pair can free a slot for a neighbor without moving the drawing.
This optional CommonJS tool searches for such a change before baking.
Run `node test.js` here with Node.js 18 or newer. No packages are needed.

## A hovering spark

Nine objects with hidden X and the spark occupy all ten slots on line 45.
The first row of a horizontal bar disappears. In the next pose the spark
is flipped vertically and the collision is on line 30.

```js
const {optimize, compare} = require('./padding.js');
const spark = new Uint8Array(32);
spark.set([0x20, 0, 0x70, 0x20, 0x20, 0], 14);
const bar = new Uint8Array(32);
bar[0] = 0xff;
const crowd = Array.from({length: 9}, () => ({x: -8, y: 30, data: bar}));
const poses = [false, true].map(yflip => [
  ...crowd,
  {x: 22, y: 30, data: spark, yflip},
  {x: 7, y: yflip ? 15 : 45, data: bar, yflip}
]);
const plan = optimize(poses, [spark]);
console.log(plan.delta, plan.recovered, plan.lost); // -1 16 0
console.log(plan.frames.map(f => f[9].y));          // [29, 31]
console.log(compare(poses[0], plan.frames[0]).after);
// {peak: 10, excess: 0, missing: 0}
```

## Inputs and results

Supply each pose in actual OAM order, up to 40 objects. Each object has
`{x, y, data, xflip, yflip}`. Use integer screen coordinates after subtracting
8 from hardware X and 16 from hardware Y. Valid ranges are −8…247 and
−16…239. Both flips default to false and must be booleans. Use the complete
32-byte `Uint8Array` for each pair, top tile first, low then high plane per
row. Keep hidden, transparent and clipped objects in the list.

- `move(data, dy, yflip = false)` returns a new pair. Add `dy` to that
  object's screen Y. The shift must be an integer from −15 to 15. Losing
  any nonzero pen throws, including outside the viewport.
- `select(items)` reports per-line `counts`, maximum occupancy `peak`,
  rejected object-rows `excess`, and pixels missing from the intended
  object layer `missing`. The 160×144 row-major maps `all` and `paint`
  show unlimited and ten-slot output. Zero is transparent. Other values
  encode `4 * (OAM index + 1) + pen`. A covered object can exceed the
  line limit with no missing pixels.
- `compare(before, after)` checks the unlimited image and each slot's
  compensated drawing, including occluded ink. It returns both sets of
  metrics plus counts of `recovered` and `lost` pixels.
- `optimize(frames, pairs)` seeks one common offset for the supplied
  nonempty target pairs. It matches objects by **data reference**.
  Reuse that same array everywhere a pair appears. Different drawings
  in one animation can share an offset. Each target must occur at least
  once. The returned `pairs` follow input order. The returned `frames`
  use those pairs and corrected origins. Unchanged objects are shared.
  Inputs are never mutated.

The search keeps zero as a control. It skips shifts that clip ink, wrap
Y, bring a vertically hidden slot onto the screen or lose even one
previously visible pixel in any pose. It maximizes total recovered pixels,
then minimizes total excess, peak occupancy and shift magnitude. A tie
favors the smaller signed shift. Inspect remaining misses and individual
line counts before adopting a plan. Some crowds have no remedy here.

## Scope

This model assumes 8×16 mode, OAM-index priority, unchanged palettes and
an unobstructed object layer. It does not simulate background priority,
X-based priority, palette writes, DMA or raster timing. Recheck the actual
display list across camera positions and transitions. Verify that both
halves of each target pair have no unlisted users. Apply the tile and
origin changes together, reversing the origin adjustment for Y-flipped
uses. Leave world positions and collision geometry alone. Validate the
result with the game's compositor and timing checks before cartridge use.
