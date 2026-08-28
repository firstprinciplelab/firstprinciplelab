#!/usr/bin/env node
'use strict';

import { loadInstitutionalContext } from '../app/Identity/Runtime/contextLoader.js';
import bootInstitutionalRuntime from '../bootstrap/institutional.js';

const context = await loadInstitutionalContext();
const runtime = await bootInstitutionalRuntime({ ...context, startNotificationWorker: false });
const maxBatchesIndex = process.argv.indexOf('--max-batches');
const maxBatches = maxBatchesIndex >= 0 ? Number(process.argv[maxBatchesIndex + 1]) : 1_000;
const result = await runtime.notifications.worker.drain({ maxBatches });
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
if (result.metrics.deadLettered > 0) process.exitCode = 2;
