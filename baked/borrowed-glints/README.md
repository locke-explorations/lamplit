# Give a copper bell the sparkle of a brook

A ripple already plays in one tile slot. What would the same 2bpp sequence
look like through a different palette, on the face of a bell? This optional
Node helper searches the existing streams, flips and palettes. It returns
a map ID and attribute for each fit, or the first reason each choice failed.
It changes no map or running game.

## Try the two paths

```sh
node baked/borrowed-glints/bell.js
node baked/borrowed-glints/test.js
```

The [example](bell.js) allows a two-pixel glint in a four-pixel strip.
Only palette 3 and the unflipped drawing fit. The candidate has bank 1,
physical tile 300, signed map ID 44, attribute 27. The largest change
between frames is three pixels. Switching paths can change four at once.
Lower `maxHandoff` to 3 and the last candidate drops out.

## Describe the destination

Pass the following to `borrow` in [index.js](index.js).

- `sources` gives each physical tile once, with its VRAM `bank` and `tile`
  counted from $8000. Use `mode: 'signed'` for physical tiles 128–383 or
  `'unsigned'` for 0–255. Each entry in `poses` is keyed by a path name
  and holds ordered 16-byte Uint8Arrays. Include all uploads that can
  appear while the destination is visible, even the starting tile.
- `paths` names each loop by `key`, gives its `frames` count (1–512),
  and sets `min`, the fewest distinct pictures allowed in any look.
  The `light` and `depth` strings each describe 64 pixels in reading order.
  An x in `light` allows an accent there. A dot requires the base color.
  In `depth`, 0 requires pen zero, 1 requires a nonzero pen and a dot
  allows both. Changing to pen zero can affect sprite priority even if
  the color is identical.
- Each entry in `looks` supplies a unique `key`, 32 RGB555 background
  `pens`, a uniform `base` color and permitted `hot` colors. The helper
  screens for positive contrast using a weighted channel sum. Inspect
  the result by eye. This search is for a flat patch with highlights.
- `originalAttr` retains bits 7 and 4. Restrict `allowed` to palette
  numbers available in the scene. Restrict `flips` to a subset of
  0, 32, 64 and 96 if necessary. The defaults try all eight palettes
  and all four orientations.
- Set `minSpots` and `maxSpots` for the allowed lit area (default 0–6).
  `maxDelta` limits changed colors per loop step including the wrap
  (default 8). `maxHandoff` limits every cross-path pair at fixed light
  (defaults to `maxDelta`). This conservative check can reject impossible
  transitions. It does not cover simultaneous changes of light and path.
  Comparing every pair can be expensive. Start with a short list of tiles.

## Check the loop in use

The water may stop animating as soon as it leaves the screen. Feed
`rests(readings, limit)` the observed `tick`, boolean `visible`, and for
visible samples the `zone` string and actual 16-byte `tile`. The report
flags a run of unchanged tile bytes longer than the limit. A zone change,
gap or invisible sample ends a run. Check palette-only animation separately.

Test the chosen map entry through real camera changes. Verify background
priority, silhouettes, table size, tile residency and timing. Reusing a slot
can avoid another upload only while the original animation stays live.
