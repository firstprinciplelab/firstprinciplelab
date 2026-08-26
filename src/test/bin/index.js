#!/usr/bin/env node
'use strict';

import('../src/cli/run.mjs').then(({ runCli }) => runCli(process.argv.slice(2))).then((code) => {
  process.exitCode = Number.isInteger(code) ? code : 0;
}).catch((error) => {
  process.stderr.write(`[rawnode-test] ${error?.stack || error}\n`);
  process.exitCode = error?.code === 'RNT_CONFIGURATION_ERROR' ? 3 : 1;
});
