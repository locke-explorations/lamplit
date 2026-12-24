// art.js: leaves, geese, sparks, the stone and its two ways across the lake, as C data. node art.js > art.c
// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const hex = s => [...Buffer.from(s, 'hex')], solid = [0, 1, 2, 3].flatMap(c => Array(8).fill([c & 1 ? 255 : 0, c & 2 ? 255 : 0]).flat());
const leaf = hex('6000e00080000000000000000000000000000000000000000000000000000000c000700000000000000000000000000000000000000000000000000000000000'), geese = hex('000000000000000004000a000000a00040000000000005000200000000000000000020005000000000000000000000000000000000000000000000001400080000000000000000000a00040000004000a00000000000020005000000000000000000500020000000000000000000000000000000000000000000000008001400'), sparks = hex('8000000000000000000000000000000000000000000000000000000000000000c000c00000000000000000000000000000000000000000000000000000000000');
const dots = rows => Array.from({ length: 16 }, (_, y) => [1, 2].map(bit => [...(rows[y] || '........')].reduce((v, d) => v << 1 | (+d & bit ? 1 : 0), 0))).flat();
const stone = [...dots(['........', '........', '...22...', '..2111..', '..1111..']), ...dots(['........', '........', '........', '...21...', '...11...'])];
// skips: x, line of the lake, refreshes from the last one, how high it flies between them. One entry for each refresh: x, y, line if it touches
const way = (x0, g0, skips) => skips.flatMap(([x, g, n, h]) => { const o = Array.from({ length: n }, (_, i) => { const t = (i + 1) / n; return [Math.round(x0 + (x - x0) * t) - 4, Math.round(80 + g0 + (g - g0) * t - 4 * h * t * (1 - t)) - 4, i + 1 === n ? g : 0]; }); x0 = x; g0 = g; return o; });
const to_sun = way(168, 44, [[140, 26, 16, 14], [118, 20, 15, 15], [103, 14, 13, 11], [93, 10, 11, 7], [87, 6, 9, 4], [84, 4, 7, 2]]);
const across = way(34, 46, [[62, 26, 16, 14], [84, 20, 15, 15], [101, 14, 13, 11], [114, 10, 11, 7], [124, 6, 9, 4], [131, 4, 7, 2]]);
const c = (name, b) => `const uint8_t ${name}[${b.length}] = {${b.join(',')}};`;
console.log(`// made by art.js\n// SPDX-License-Identifier: GPL-3.0-only\n#include <stdint.h>\n${c('live_sprites', [...leaf, ...geese, ...solid, ...sparks, ...stone, ...Array(128).fill(0)])}\n${c('stone_path', [...to_sun, ...across].flat())}`);
