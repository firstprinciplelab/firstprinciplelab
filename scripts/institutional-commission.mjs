#!/usr/bin/env node
'use strict';

import configuration from '../config/commissioning.js';
import loadCommissioningContext from '../app/Identity/Commissioning/CommissioningContext.js';
import InstitutionalCommissioner from '../app/Identity/Commissioning/InstitutionalCommissioner.js';

const flags = new Set(process.argv.slice(2));
const includeHttp = flags.has('--http') || flags.has('--full');
const includeRecovery = flags.has('--recovery') || flags.has('--full');

const context = await loadCommissioningContext({
  root: process.cwd(),
  contextModule: configuration.contextModule,
});

const commissioner = new InstitutionalCommissioner({
  root: process.cwd(),
  configuration,
});

const result = await commissioner.run({
  commissioningContext: context,
  includeHttp,
  includeRecovery,
});

console.log(JSON.stringify(result.report.summary, null, 2));
console.log(`Report: ${result.output.file}`);
console.log(`Fingerprint: ${result.output.fingerprint}`);

process.exitCode = result.accepted ? 0 : 1;
