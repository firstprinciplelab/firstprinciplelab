#!/usr/bin/env node
'use strict';

const { runCli } = require('../src/enterprise/console/run.js');
runCli(process.argv.slice(2)).then((code) => {
  process.exitCode = Number.isInteger(code) ? code : 0;
}).catch((error) => {
  process.stderr.write(`[rawnode-bson] ${error?.stack || error}\n`);
  process.exitCode = 1;
});
