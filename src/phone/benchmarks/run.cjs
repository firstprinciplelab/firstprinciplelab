#!/usr/bin/env node
'use strict';

const { performance, monitorEventLoopDelay } = require('node:perf_hooks');
const { PhoneMessage, ProviderRegistry, MemoryQueueStore, IdempotencyManager } = require('../index.cjs');
const { ProviderRouter } = require('../src/routing/ProviderRouter.cjs');

const iterations = Math.max(1_000, Number(process.env.PHONE_BENCH_ITERATIONS || process.argv[2] || 50_000));
const security = {
  maxMessageBytes: 64 * 1024,
  maxSegments: 100,
  maxMedia: 10,
  maxMediaUrlBytes: 4096,
  allowedMediaProtocols: ['https:'],
  allowHttpMediaInDevelopment: false,
  blockPrivateMediaHosts: false,
};

function memory() {
  const value = process.memoryUsage();
  return { heapUsed: value.heapUsed, rss: value.rss };
}

function result(name, count, elapsedMs, before, after, extra = {}) {
  return {
    name,
    operations: count,
    elapsedMs: Number(elapsedMs.toFixed(3)),
    operationsPerSecond: Math.round((count / elapsedMs) * 1000),
    nanosecondsPerOperation: Math.round((elapsedMs * 1e6) / count),
    heapDeltaBytes: after.heapUsed - before.heapUsed,
    rssDeltaBytes: after.rss - before.rss,
    ...extra,
  };
}

function syncBench(name, count, fn) {
  const before = memory();
  const started = performance.now();
  for (let index = 0; index < count; index += 1) fn(index);
  const elapsed = performance.now() - started;
  return result(name, count, elapsed, before, memory());
}

async function asyncBench(name, count, fn) {
  const before = memory();
  const started = performance.now();
  await fn(count);
  const elapsed = performance.now() - started;
  return result(name, count, elapsed, before, memory());
}

async function main() {
  const histogram = monitorEventLoopDelay({ resolution: 10 });
  histogram.enable();
  const results = [];

  results.push(syncBench('message normalization + GSM-7 segmentation', iterations, (index) => {
    new PhoneMessage(
      { to: '+15551234567', message: `RawNode transactional message ${index}`, id: `m-${index}` },
      { strictPhoneNumbers: true, security },
    );
  }));

  const registry = new ProviderRegistry();
  const providers = new Map([
    ['log', registry.create('log', {}, { logger: { info() {} } })],
    ['null', registry.create('null', {})],
  ]);
  const router = new ProviderRouter({ defaultProvider: 'log', fallbackProviders: ['null'] });
  const routeMessage = new PhoneMessage(
    { to: '+15551234567', message: 'Routing benchmark', id: 'route' },
    { strictPhoneNumbers: true, security },
  );
  results.push(syncBench('provider routing + capability filtering', iterations * 2, () => {
    const names = router.route(routeMessage, providers);
    const required = router.requiredCapabilities(routeMessage);
    for (const name of names) router.supports(providers.get(name), required);
  }));

  const idempotency = new IdempotencyManager({ maxEntries: iterations + 10 });
  results.push(await asyncBench('idempotency writes', Math.min(iterations, 20_000), async (count) => {
    for (let index = 0; index < count; index += 1) {
      await idempotency.execute(`bench:${index}`, async () => index);
    }
  }));
  results.push(await asyncBench('idempotency cache hits', Math.min(iterations, 20_000), async (count) => {
    for (let index = 0; index < count; index += 1) {
      await idempotency.execute(`bench:${index}`, async () => -1);
    }
  }));
  await idempotency.close();

  const queueCount = Math.min(iterations, 25_000);
  const queue = new MemoryQueueStore({ maxItems: queueCount + 10, maxAttempts: 3 });
  results.push(await asyncBench('memory queue enqueue', queueCount, async (count) => {
    for (let index = 0; index < count; index += 1) {
      await queue.enqueue({ id: index, to: '+15551234567', message: 'Queued' }, { id: `q-${index}`, availableAt: Date.now() - 1 });
      if ((index & 1023) === 1023) await new Promise((resolve) => setImmediate(resolve));
    }
  }));
  results.push(await asyncBench('memory queue claim + ack', queueCount, async (count) => {
    let completed = 0;
    while (completed < count) {
      const jobs = await queue.claim({ owner: 'bench', limit: Math.min(256, count - completed) });
      for (const job of jobs) await queue.ack(job.id, 'bench');
      completed += jobs.length;
      await new Promise((resolve) => setImmediate(resolve));
    }
  }));
  await queue.close();

  await new Promise((resolve) => setTimeout(resolve, 25));
  histogram.disable();

  const eventLoop = {
    minMs: Number((histogram.min / 1e6).toFixed(3)),
    meanMs: Number((histogram.mean / 1e6).toFixed(3)),
    p50Ms: Number((histogram.percentile(50) / 1e6).toFixed(3)),
    p95Ms: Number((histogram.percentile(95) / 1e6).toFixed(3)),
    p99Ms: Number((histogram.percentile(99) / 1e6).toFixed(3)),
    maxMs: Number((histogram.max / 1e6).toFixed(3)),
  };

  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    node: process.version,
    platform: `${process.platform}/${process.arch}`,
    configuredIterations: iterations,
    results,
    eventLoop,
  };

  if (process.argv.includes('--json') || process.env.PHONE_BENCH_JSON === 'true') {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    console.table(results.map(({ name, operations, elapsedMs, operationsPerSecond, nanosecondsPerOperation, heapDeltaBytes }) => ({
      name, operations, elapsedMs, operationsPerSecond, nanosecondsPerOperation, heapDeltaBytes,
    })));
    console.log('Event-loop delay:', eventLoop);
  }
}

main().catch((error) => {
  process.stderr.write(`[rawnode-phone:bench] ${error?.stack || error}\n`);
  process.exitCode = 1;
});
