'use strict';
import { performance } from 'node:perf_hooks';
import { HashManager } from '../index.js';

const manager = new HashManager({ profile: 'testing', production: false });
const loops = Number(process.env.LOOPS || 100_000);
const started = performance.now();
for (let index = 0; index < loops; index++) manager.sum(`rawnode-${index}`, { algorithm: 'sha256' });
const durationMs = performance.now() - started;
console.log(JSON.stringify({ operation: 'sha256', loops, durationMs, operationsPerSecond: loops / (durationMs / 1000) }, null, 2));
await manager.dispose();
