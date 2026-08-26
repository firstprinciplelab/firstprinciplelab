#!/usr/bin/env node
'use strict';

import { performance } from 'node:perf_hooks';
import { LiveActionScheduler } from '../../src/live/src/vnext/delivery/LiveActionScheduler.js';

const iterations = Math.max(1_000, Number(process.argv[2] || 50_000));
const components = Math.max(1, Number(process.argv[3] || 1_000));
const scheduler = new LiveActionScheduler({
  maxConcurrent: 128,
  maxQueued: iterations + 100,
  maxQueuedPerKey: Math.ceil(iterations / components) + 10,
  defaultTimeoutMs: 0,
});

const started = performance.now();
const tasks = [];
for (let index = 0; index < iterations; index++) {
  tasks.push(scheduler.schedule(`component-${index % components}`, () => index));
}
await Promise.all(tasks);
const ms = performance.now() - started;

process.stdout.write(`${JSON.stringify({
  iterations,
  components,
  ms,
  operationsPerSecond: Math.round(iterations / (ms / 1000)),
  scheduler: scheduler.snapshot(),
}, null, 2)}\n`);
scheduler.close();
