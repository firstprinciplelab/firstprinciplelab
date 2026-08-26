#!/usr/bin/env node
'use strict';

import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { PaymentManager } from '../index.mjs';
import { FakePaymentProvider } from '../src/enterprise/testing/FakePaymentProvider.mjs';

const iterations = Math.max(1, Number(process.env.PAYMENT_BENCH_ITERATIONS || process.argv[2] || 10_000));
const provider = new FakePaymentProvider();
const payment = new PaymentManager({
  profile: 'strict',
  default: 'fake',
  providers: { fake: { enabled: true } },
  metrics: { enabled: false },
  events: { persistOutbox: false },
  outbox: { enabled: false, autoStart: false },
}, { providers: { fake: provider }, startOutbox: false });

const loop = monitorEventLoopDelay({ resolution: 10 });

function delayMs(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n >= 9e15) return null;
  return n / 1e6;
}
loop.enable();
const memoryBefore = process.memoryUsage();
const cpuBefore = process.cpuUsage();
const start = performance.now();

try {
  for (let index = 0; index < iterations; index++) {
    await payment.execute('payments.create', 'fake', { amount: 100, currency: 'USD' }, {
      idempotencyKey: `benchmark-${index}`,
    });
  }

  const durationMs = performance.now() - start;
  const cpu = process.cpuUsage(cpuBefore);
  const memoryAfter = process.memoryUsage();
  loop.disable();
  const delaySampled = Number.isFinite(Number(loop.mean)) && Number(loop.max) > 0;

  process.stdout.write(`${JSON.stringify({
    benchmark: 'rawnode-payment-orchestration',
    iterations,
    durationMs,
    operationsPerSecond: Math.round(iterations / durationMs * 1_000),
    providerEffects: provider.count('payments.create'),
    cpuMs: (cpu.user + cpu.system) / 1_000,
    heapDeltaBytes: memoryAfter.heapUsed - memoryBefore.heapUsed,
    rssDeltaBytes: memoryAfter.rss - memoryBefore.rss,
    eventLoopDelayMs: {
      sampled: delaySampled,
      min: delaySampled ? delayMs(loop.min) : null,
      mean: delaySampled ? delayMs(loop.mean) : null,
      p95: delaySampled ? delayMs(loop.percentile(95)) : null,
      p99: delaySampled ? delayMs(loop.percentile(99)) : null,
      max: delaySampled ? delayMs(loop.max) : null,
    },
    note: 'This isolates framework orchestration overhead with an in-process provider. It does not represent third-party network latency.',
  }, null, 2)}\n`);
} finally {
  loop.disable();
  await payment.close({ force: true, flushOutbox: false });
}
