# Does the light move with the scenery?

When a camera pans, the skyline can trail the ground by a frame. Even with both
layers lined up, a palette change can make a stationary highlight flicker. These
two optional Node checks separate the scroll error from the visible color change.
Run `node baked/registration/test.js` from the repository root. The fixtures are
synthetic and use the existing [Glow renderer](../glow.js).

## A one-pixel pan

From this directory, try the following in Node.

```js
const { checkScroll, overlap } = require('./index.js');

// The ground wraps to 0 one frame before the skyline catches up.
const log = checkScroll([[12, 255, 255], [13, 255, 0], [14, 0, 0]]);
console.log(log.offsets);
// [{ tick: 13, actual: 255, expected: 0, dx: 1, matchesPrevious: true }]

const a = Uint16Array.of(0, 10, 20, 30);
const b = Uint16Array.of(10, 21, 30, 40);
console.log(overlap(a, b, 4, 1));
// { seen: 3, covered: 0, mismatch: 1, first: { y: 0, xA: 2, xB: 1, a: 20, b: 21 } }
```

### Compare scroll samples

`checkScroll(rows, bias = 0)` takes increasing `[tick, actual, reference]` rows.
Read both horizontal scroll bytes from the **same displayed frame**. Mixing
the next frame's registers with the last picture can manufacture a lag.
For intentional parallax, supply the predicted scroll as the reference.

`offsets` lists each mismatch. Its `dx` is the correction needed to reach
`reference + bias` modulo 256, in the range −128 to 127. `matchesPrevious`
means the actual byte equals the previous tick's target. A gap breaks this
comparison. Use that flag to pick frames for a closer look at update timing.

### Compare rendered colors

`overlap(a, b, width, dx, maskA, maskB)` takes equal-sized, row-major
`Uint16Array` or `Uint32Array` frames with one packed color per pixel. Use
resolved colors such as RGB555. Palette indices alone can hide lighting changes.
For interleaved RGB888 bytes use `overlapGlow(Glow.show(a), Glow.show(b), dx)`
with two baked pictures. It uses Glow's dimensions and reports colors as
`0xRRGGBB` integers. [The test](test.js) changes a single palette entry while
keeping the dots and tiles fixed.

Here `dx` is **camera movement** in whole pixels from A to B, independent of
the scroll correction above. A pan right by 1 compares A at x + 1 with B at x.
Reverse the frames and use −1 for the return trip. Newly exposed columns
fall outside the comparison. Coordinates start at zero.

Both functions take optional trailing masks, one `Uint8Array` byte per pixel
in each frame's own screen coordinates. Pass `null` for an absent mask.
A nonzero byte on either side skips the pair once. Check `seen` and `covered`
alongside `mismatch`. An empty visible overlap throws. `first` is null when
all visible pairs agree.

Compare a fixed lighting state with the same vertical position. Test moving
objects, intentional animation, and masked areas separately. Matching pixels
alone cannot establish raster timing or explain why a color changed.
