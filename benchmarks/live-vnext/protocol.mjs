#!/usr/bin/env node
'use strict';

import { performance } from 'node:perf_hooks';
import { normalizeLivePacket } from '../../src/live/src/protocol/LiveProtocol.js';
import { LiveOperationLedger } from '../../src/live/src/vnext/delivery/LiveOperationLedger.js';

const iterations = Math.max(1_000, Number(process.argv[2] || 250_000));
const tuple = ['live_action', { operationId: 'bench-operation-0001', action: 'increment', params: [1] }];
let started = performance.now();
for (let index = 0; index < iterations; index++) normalizeLivePacket(tuple);
const protocolMs = performance.now() - started;

const ledger = new LiveOperationLedger({ maxEntries: iterations + 10, ttlMs: 60_000 });
started = performance.now();
for (let index = 0; index < iterations; index++) {
  ledger.admit({ operationId: `bench-${String(index).padStart(8, '0')}`, input: { action: 'increment', index } });
}
const ledgerMs = performance.now() - started;

process.stdout.write(`${JSON.stringify({
  iterations,
  protocol: { ms: protocolMs, operationsPerSecond: Math.round(iterations / (protocolMs / 1000)) },
  ledgerAdmission: { ms: ledgerMs, operationsPerSecond: Math.round(iterations / (ledgerMs / 1000)) },
  memory: process.memoryUsage(),
}, null, 2)}\n`);
