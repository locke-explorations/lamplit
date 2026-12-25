// licenses.js: the license text that goes with every file somebody takes home from here. No dependencies, runs in Node and in a browser.
// SPDX-License-Identifier: MIT
(function (root, make) { if (typeof module === 'object') module.exports = make(); else root.Licenses = make(); })(this, function () {
'use strict';
const HOME = 'https://github.com/locke-explorations/lamplit';
const mit = who => `MIT License

Copyright (c) ${who}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;
const ours = mit('2026 locke-explorations');
// for a scene that somebody made: the drawing is theirs, the rest is ours
const scene = `The picture of this scene, art.png and what was made from it, belongs to whoever drew it. The license below is not about it.
Everything else here comes from Lamplit, ${HOME}, and is under this license:

${ours}`;
// for the engine plugin, which quotes a few lines of GB Studio in its patch
const engine = `${ours}
----------------------------------------------------------------------

engine/src/core/fade_manager.c.patch quotes a few lines of GB Studio, https://github.com/chrismaltby/gb-studio, to change them:

${mit('2019-2026 Chris Maltby')}`;
return { HOME, mit, ours, scene, engine };
});
