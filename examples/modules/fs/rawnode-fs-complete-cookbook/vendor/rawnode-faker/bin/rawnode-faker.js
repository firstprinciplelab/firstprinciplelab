#!/usr/bin/env node
'use strict';

import { runCli } from '../src/cli/run.js';

runCli().catch((error) => {
  process.stderr.write(`[rawnode-faker] ${error?.stack || error}\n`);
  process.exitCode = 1;
});
