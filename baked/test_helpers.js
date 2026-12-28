// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

// Test the host tools present in this checkout. Enumerating the supported
// directories keeps the browser suite and its separate dependencies out.
const fs = require('node:fs');
const path = require('node:path');

const tools = [
  'sun-cast', 'registration', 'sprite-padding', 'ink-joins',
  'light-curves', 'borrowed-glints', 'table-space', 'sprite-stitch'
];

function runHelpers(test) {
  const entries = new Set(fs.readdirSync(__dirname));
  const present = tools.filter(name => entries.has(name));
  console.log('Offline helpers found: ' + (present.join(', ') || 'none'));
  for (const name of present) {
    test(name, () => {
      // A missing test in an installed directory should fail the suite.
      require(path.join(__dirname, name, 'test.js'));
    });
  }
}

module.exports = runHelpers;

if (require.main === module) {
  runHelpers((name, run) => {
    run();
    console.log('  ok  ' + name);
  });
}
