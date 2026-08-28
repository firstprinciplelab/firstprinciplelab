#!/usr/bin/env node
'use strict';

import process from 'node:process';
import { loadInstitutionalContext } from '../app/Identity/Runtime/contextLoader.js';
import bootInstitutionalRuntime from '../bootstrap/institutional.js';

const context = await loadInstitutionalContext();
const runtime = await bootInstitutionalRuntime({
  ...context,
  startNotificationWorker: false,
});
const worker = runtime.notifications.worker;

let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  process.stderr.write(`[FPL Notifications] ${signal} received; stopping worker.\n`);
  await worker.stop(`signal:${signal}`);
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => void shutdown(signal));
}

await worker.start();
process.stdout.write(`${JSON.stringify(await worker.diagnostics(), null, 2)}\n`);

while (!stopping && worker.state !== 'failed' && worker.state !== 'stopped') {
  await new Promise((resolve) => setTimeout(resolve, 1_000));
}
if (worker.state === 'failed') process.exitCode = 1;
