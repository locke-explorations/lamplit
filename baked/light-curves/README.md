# Let the windows light up before the stars come out

A single fade darkens the whole picture together. This Node helper gives
each sky stop and each lamp its own clock. It produces ordinary
[Scene](../scene.js) pictures that [Glow](../glow.js) can bake together.

## See the boathouse

From the repository root with Node 18 or later, run

```sh
node baked/light-curves/test.js
node baked/light-curves/cove.js cove.png
```

The second command creates a new PNG and refuses to overwrite a file. Read
the four frames of the top row, then the four below. The sun peaks in the
third interval, the panes warm first, the water catches up, and stars appear
only at the end. The sheet contains eight 160 × 144 outputs of `Glow.show`.
All share one dot pattern and tile assignment. The [drawing](cove.js) is
generated locally with no image downloads or dependencies.

## Light an existing scene

For a scene with one fixed lamp, try this in the helper directory.

```js
const { lightCurves } = require('./index.js');
const Glow = require('../glow.js');
const scene = {
  art: new Uint8Array(3 * Glow.N).fill(145),
  lamps: [{color: '#ffb857', power: 0.3, spots: [{x: 105, y: 64, r: 5}]}]
};
const dusk = lightCurves({
  ambient: [
    {y: 0, keys: [[0, '#aaccef'], [30, '#22254b']]},
    {y: 70, keys: [[0, '#fce7ac'], [15, '#ff916a'], [30, '#585585']]}
  ],
  lamps: [[[10, 0], [20, 1]]]
});
const picture = dusk.render(scene);
const baked = Glow.bake([0, 10, 15, 20, 30].map(picture));
const night = Glow.show(baked, 4);
```

- Times are nonnegative integers in your own units. Within each track,
  give strictly increasing times. Values hold before the first key and
  after the last. To pause mid-curve, repeat a value at two different times.
  You can sample in any order, including backwards.
- Ambient stops have increasing screen rows from 0 to 143. Each stop
  takes `#rrggbb` keys. The helper blends in linear light and leaves vertical
  interpolation to Scene. These stops replace the scene's ambient setting.
- Provide one list of level keys per lamp in scene order, with values from
  0 to 1. Use `[]` for an unlit scene. `dusk.at(t)` returns the ambient stops
  and levels without computing a picture.
- Call `render` once per fixed scene. It reuses supplied fields or traces each
  missing field once. Keep the art, walls, spots and light fields fixed for
  the lifetime of the returned function. A change of geometry needs a new one.

Only the selected looks are baked. Choose sample times and playback separately.
Inspect quantized pictures for lost stars, sudden jumps and clipped colors.
Each extra look can consume cartridge space. Check the final table size and
timing in your own player. This helper adds no runtime interpolation.
