#!/usr/bin/env node
'use strict';

import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(process.env.WIRE_ROOT || process.cwd());
const label = process.env.WIRE_LABEL || 'wire';
const iterations = Math.max(1_000, Number(process.env.WIRE_ITERATIONS || 20_000));
const rounds = Math.max(3, Math.min(15, Number(process.env.WIRE_ROUNDS || 7)));
const protocolModule = await import(pathToFileURL(path.join(root, 'core/protocol.js')).href);
const protocol = new protocolModule.WireProtocol({
  segmentedWire: false,
  verifyChecksum: true,
  strictFlags: process.env.WIRE_STRICT === 'true',
});
const command = { find: 'users', filter: { tenant_id: 'tenant-1', active: true }, limit: 25, $db: 'application' };

function one() {
  const message = protocol.encode(command, { checksum: true, contiguous: true });
  protocol.decode(message);
}
for (let index = 0; index < Math.min(5_000, iterations); index++) one();

const samples = [];
const memoryBefore = process.memoryUsage();
for (let round = 0; round < rounds; round++) {
  const started = performance.now();
  for (let index = 0; index < iterations; index++) one();
  const durationMS = performance.now() - started;
  samples.push({
    round: round + 1,
    durationMS,
    operationsPerSecond: iterations / (durationMS / 1_000),
    nanosecondsPerOperation: durationMS * 1e6 / iterations,
  });
}
const memoryAfter = process.memoryUsage();
const ordered = [...samples].sort((left, right) => left.operationsPerSecond - right.operationsPerSecond);
const median = ordered[Math.floor(ordered.length / 2)];
const latency = [...samples].map((item) => item.nanosecondsPerOperation).sort((left, right) => left - right);
const latencyAt = (fraction) => latency[Math.min(latency.length - 1, Math.floor((latency.length - 1) * fraction))];

process.stdout.write(`${JSON.stringify({
  name: `${label}.op_msg.contiguous.encode_decode`,
  iterations: iterations * rounds,
  iterationsPerRound: iterations,
  rounds,
  durationMS: median.durationMS,
  operationsPerSecond: median.operationsPerSecond,
  nanosecondsPerOperation: median.nanosecondsPerOperation,
  sampleLatencyMS: {
    p50: latencyAt(0.50) / 1e6,
    p95: latencyAt(0.95) / 1e6,
    p99: latencyAt(0.99) / 1e6,
    max: Math.max(...samples.map((item) => item.nanosecondsPerOperation)) / 1e6,
  },
  memoryDelta: Object.fromEntries(Object.keys(memoryAfter).map((key) => [key, memoryAfter[key] - memoryBefore[key]])),
  samples,
}, null, 2)}\n`);
