# Count the tables before changing the player

Can repeated colors or mirrored tiles pay for their own lookup tables? This
offline Node tool measures both, keeps the original data when it wins and
checks that every candidate expands to the input bytes. It writes no files.

## Try it

From the repository root, run

```sh
node baked/table-space/test.js
node baked/table-space/index.js baked/sunset/baked/0 baked/sunset/baked/1
```

The test includes all 16 checked-in sunset scenes. The second command
compares two. Each argument is a path prefix for one pair of `.tiles`
and `.looks` files.

At revision `3e02a0b`, the 16 scenes together gave these byte counts.

| Data | Existing | Best indexed layout | Keep |
| --- | ---: | ---: | ---: |
| Tile patterns and palette numbers | 97,920 | 109,382 | 97,920 |
| Colors | 595,680 | 461,142 | 461,142 |
| Total retained | 693,600 | | 559,062 |

The winning color layout used 39,019 eight-byte blocks (312,152 bytes),
148,920 bytes of references and 70 bytes of header and lengths. The
**134,538-byte difference** is a storage opportunity before code, alignment
or banking. Only two tile references needed a flip. The tile index would
have cost more than it saved.

## Use from Node

```js
const { plan, summary, unpack } = require('./index.js');
function compare(scenes) {
  const result = plan(scenes);
  console.log(summary(result));
  return result.looks.bytes ? unpack(result.looks.bytes) : scenes.map(s => s.looks);
}
```

Supply a nonempty array of objects with `tiles` and `looks` byte arrays.
Use [Glow](../glow.js) output, with 5,760 pattern bytes followed by 360
palette numbers in 0–7. Concatenate the color bytes of all looks in each
scene in playback order. Each RGB555 word is little-endian, high bit clear.
The tool checks bytes independently of how many looks the player expects.

The two streams choose independently. Each result reports raw, stored and
saved bytes, the chosen mode and the attempted layouts. Mode 0 means keep
the original files with their existing boundaries. Its `bytes` is null. Other
modes return a Node Buffer. `unpack` returns one Buffer per input in order.
This comparison format is internal to the tool. The stock player still
takes its usual files.

## What counts toward the cost

Each indexed stream includes a mode byte, a block-size byte, two 16-bit
counts (files, dictionary entries), and a 32-bit original byte length for
every file. Integers are little-endian. The dictionary comes first, then
the references in input order.

- Mode 1 compares exact color blocks of 4, 8, 16, 32 or 64 bytes, with a
  16-bit index. Skip sizes that straddle a file boundary or need more
  than 65,535 entries. No color approximation or reordering.
- Mode 2 stores a tile's 11-bit index, three palette bits and two flips in
  one 16-bit word. Mode 3 uses a 14-bit index, two flips and a separate
  palette byte. Horizontal flip is bit 14 and vertical flip bit 15. A
  dictionary over 16,384 tiles falls back to raw. The decoder restores
  the original 2bpp orientation and attribute byte.
- Every candidate includes references and metadata. Ties keep the
  original layout when available. A decoder checks structural bounds.
  To catch a valid index pointing at the wrong block, the planner also
  compares each decoded file with its original.

This is an estimate of payload size. A global dictionary can span banks
and a random read may be costly. Test bank placement, additional code,
working memory, latency and actual frame deadlines before changing a player.
No claim of a smaller ROM or newly empty banks follows from these counts.
