#!/usr/bin/env node
'use strict';

import { bootFirstPrincipleLabFiles } from '../app/Files/Runtime/FileRuntime.js';

const runtime = await bootFirstPrincipleLabFiles();
const diagnostics = await runtime.repository.diagnostics();
const output = {
  ok: true,
  driver: runtime.config.driver,
  storageDriver: runtime.config.storageDriver,
  requireTransactions: runtime.config.requireTransactions,
  storage: runtime.store.snapshot?.() || runtime.store.constructor.name,
  scanners: runtime.scanners.snapshot?.() || null,
  worker: runtime.worker.snapshot(),
  diagnostics,
  workflow: {
    id: runtime.workflow.registry.get?.('studio-artifact', '1.0.0')?.id || 'studio-artifact',
    version: '1.0.0',
  },
};
console.log(JSON.stringify(output, null, 2));
