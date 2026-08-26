#!/usr/bin/env node
'use strict';

import { runCli } from '../src/console/run.js';

runCli(process.argv.slice(2)).catch((error) => {
  process.stderr.write(`[rawnode-colors] ${error?.stack || error}\n`);
  process.exitCode = 1;
});
