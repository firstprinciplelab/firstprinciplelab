#!/usr/bin/env node
'use strict';

import configuration from '../config/commissioning.js';
import loadCommissioningContext from '../app/Identity/Commissioning/CommissioningContext.js';
import DurabilityCheckpoint from '../app/Identity/Commissioning/DurabilityCheckpoint.js';

const mode = process.argv[2];
if (!['prepare', 'verify'].includes(mode)) {
  console.error('Usage: node scripts/institutional-restart-checkpoint.mjs <prepare|verify>');
  process.exit(2);
}

const context = await loadCommissioningContext({
  root: process.cwd(),
  contextModule: configuration.contextModule,
});

const checkpoint = new DurabilityCheckpoint({
  directory: configuration.checkpointDirectory,
  ownerEmail: configuration.ownerEmail,
  workflowSubjectId: configuration.workflowSubjectId,
});

const result = mode === 'prepare'
  ? await checkpoint.prepare(context.runtime)
  : await checkpoint.verify(context.runtime);

console.log(JSON.stringify(result, null, 2));

if (mode === 'verify' && !result.matches) process.exitCode = 1;
