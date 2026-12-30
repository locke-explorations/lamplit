// tries.js: runs the tries of Glow.begin or Lake.begin side by side, in threads. For Node, the page does it in its work().
// SPDX-License-Identifier: MIT
'use strict';
const { Worker, parentPort, workerData } = require('worker_threads'), os = require('os'), Makers = { Glow: require('./glow.js'), Lake: require('./lake.js') };
if (workerData && workerData.tries) { const { by, share, tries, first, step } = workerData; for (let t = first; t < tries; t += step) parentPort.postMessage({ t, one: Makers[by].attempt(share, t) }); }
// Gives what each attempt() gave, in order. done: hears how many are ready
async function all({ by, share, tries }, done = () => {}, threads = Math.min(4, os.availableParallelism())) {
  const tried = [], step = Math.min(Math.ceil(tries), threads); let n = 0;
  if (step > 1) await Promise.all(Array.from({ length: step }, (_, first) => new Promise(ready => {
    const w = new Worker(__filename, { workerData: { by, share, tries, first, step } });
    w.on('message', ({ t, one }) => { tried[t] = one; done(++n); }); w.on('error', () => {}); w.on('exit', ready);
  }))).catch(() => {});
  for (let t = 0; t < tries; t++) if (!tried[t]) { tried[t] = Makers[by].attempt(share, t); done(++n); } // no threads, or one broke
  return tried;
}
module.exports = { all };
