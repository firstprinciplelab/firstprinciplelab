#!/usr/bin/env node
'use strict';

import configuration from '../config/commissioning.js';
import loadCommissioningContext from '../app/Identity/Commissioning/CommissioningContext.js';
import InstitutionalCommissioner from '../app/Identity/Commissioning/InstitutionalCommissioner.js';

const context = await loadCommissioningContext({
  root: process.cwd(),
  contextModule: configuration.contextModule,
});

const commissioner = new InstitutionalCommissioner({
  root: process.cwd(),
  configuration: {
    ...configuration,
    requireHttpAcceptance: false,
    requireRecoveryProof: false,
  },
});

const result = await commissioner.run({
  commissioningContext: context,
  includeHttp: false,
  includeRecovery: false,
});

console.log(JSON.stringify(result.report.summary, null, 2));
console.log(`Report: ${result.output.file}`);

process.exitCode = result.accepted ? 0 : 1;
