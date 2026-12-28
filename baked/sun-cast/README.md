# Cast patterned sunlight on a path

Draw the holes between leaves or the gaps in a roof once. As the camera
advances, the shadow stays on the ground, gets narrower in the distance
and repeats at the end of the path. This optional Node helper produces one
light field for [Scene](../scene.js). It has no dependencies beyond Lamplit.

## Try it

Run `node baked/sun-cast/test.js` from the repository root. The test follows
ground points in both directions, including the loop join, and checks that
lit and shaded pixels still differ after [Glow](../glow.js) bakes two looks.

In this directory, the following makes a sky and path in plain colors so
you can see just the projected shape. Replace the flat art with your drawing.
Use `rgb` as 160 × 144 interleaved red, green and blue bytes.

```js
const { sunCast } = require('./index.js');
const Scene = require('../scene.js');
const Glow = require('../glow.js');
const cast = sunCast([
  '...#....', '..###...', '.##.##..', '###.#..#', '..##.##.', '..#.....'
], { height: 1.8, focal: 96, repeat: 3.4, poses: 16 }, {
  left: -0.4, span: 1.25, depth: 1.4, position: 0.65,
  skew: 0.175, rake: -0.044, penumbra: 0.05
});
const scene = Scene.light({
  art: new Uint8Array(3 * Glow.N).fill(160), ambient: '#555577', haze: 0,
  lamps: [{ field: cast.field(2, { horizon: 72, samples: 4 }),
    spots: [], color: '#ffe5ac', power: 0.13 }]
});
const baked = Glow.bake([scene.picture([0]), scene.picture([1])]);
const rgb = Glow.show(baked, 1);
```

## Place the shadow

- Each `#` blocks the light at a cell centre. A dot admits it. Columns run
  to the right. The first row is nearest. Cell values blend bilinearly.
- Measure camera height, repeat distance, shadow width (`span`) and depth
  in one common unit. Focal length is in screen pixels. Advancing by
  `poses` moves the camera one repeat. Fractional and negative poses work.
- `left` and `position` locate the middle of the left edge before shearing.
  Increasing `skew` pulls the right side nearer. Increasing `rake` slides
  the far end right. Both default to zero. Leave one whole source row of
  empty distance between repeats for the two half-cell margins.
- A positive `penumbra` adds four softer samples that far away in ground
  units. The sharp centre carries half the weight. Zero uses one sample.
- `field(pose, options)` returns 23,040 light levels in a Float32Array.
  Set `horizon` to the first ground row. The vanishing point defaults to
  `centre: 80`. Choose 1 to 16 `samples` **per axis** (default 2). An optional
  `ground` mask takes one byte per pixel. Sky and zero mask bytes receive
  none of this light. Ambient and other lamps are unaffected.
- For diagnostics, `blocked(x, z)` and `sample(u, d, pose)` give the blocked
  fraction before pixel averaging. The latter takes pixel offsets to the
  right of and below the vanishing point. Use positive `d`.

A bake shares dots and tile assignments across lighting levels. Bake each
distinct camera pose separately if the geometry moves. Check distant detail,
tile cost, bank space and display timing in the target player. The helper
computes a flat ground projection offline and has no cartridge playback code.
