#!/usr/bin/env node
'use strict';

import { bootFirstPrincipleLabFiles } from '../app/Files/Runtime/FileRuntime.js';

const runtime = await bootFirstPrincipleLabFiles();
const worker = runtime.worker;
let stopping = false;

async function stop(signal) {
  if (stopping) return;
  stopping = true;
  process.stderr.write(`[FPL File Worker] ${signal}; stopping claims.\n`);
  worker.stop();
}

process.once('SIGINT', () => void stop('SIGINT'));
process.once('SIGTERM', () => void stop('SIGTERM'));

process.stdout.write(`${JSON.stringify({
  event: 'file-worker.started',
  owner: worker.owner,
  driver: runtime.config.driver,
  storageDriver: runtime.config.storageDriver,
  at: new Date().toISOString(),
})}\n`);

await worker.start();
process.stdout.write(`${JSON.stringify({
  event: 'file-worker.stopped', snapshot: worker.snapshot(), at: new Date().toISOString(),
})}\n`);
