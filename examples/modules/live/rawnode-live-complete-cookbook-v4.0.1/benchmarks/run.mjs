#!/usr/bin/env node
'use strict';

import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import os from 'node:os';
import {
  LIVE_CAPABILITY,
  LIVE_PACKET,
  LiveActionScheduler,
  LiveCluster,
  LiveComponent,
  LiveOperationLedger,
  LiveResumeRegistry,
  LiveRuntime,
  MemoryLiveStateStore,
  RedisLiveStateStore,
  action,
  createSnapshot,
  normalizeLivePacket,
  signSnapshot,
  verifySnapshot,
} from '#live';
import {
  LiveCommandExecutor,
  LiveCommandRegistry,
  LiveComponentGraph,
  LivePatchPipeline,
  LiveRequestBundler,
  LiveStreamController,
} from '#rawnode-live/browser';
import { LiveClientTransport } from '../vendor/app/resources/assets/js/live/transport/LiveClientTransport.js';
import LiveTestCase from '../vendor/rawnode-live/server/src/testing/LiveTestCase.js';
import { FakeLiveConnection } from '../vendor/rawnode-live/server/src/testing/FakeLiveConnection.js';
import { FakeApp, createView } from '../tests/support/FakeApp.js';
import { FakeDocument, append } from '../tests/support/fake-dom.js';
import { FakeRedis } from '../examples/live/12-redis-state/FakeRedis.js';
import { FakeClusterRedis } from '../examples/live/28-cluster/FakeClusterRedis.js';

const results = [];
const validationBoundaries = [
  'Native browser DOM timings require Chromium, Firefox, Safari, mobile Safari, and mobile Chrome execution.',
  'Redis numbers use the source-compatible in-memory FakeRedis and are not network or server latency measurements.',
  'Cluster numbers use an in-process fake Pub/Sub bus and are not multi-process or multi-node capacity measurements.',
  'Transport memory numbers instantiate RawSocketClient owners without opening real network sockets.',
  'No cross-framework comparison or production capacity claim is made by this script.',
];

class BenchmarkCounter extends LiveComponent {
  static key = 'benchmark-counter';
  static view = 'live.benchmark-counter';
  static explicitActions = true;
  static actions = { increment: action(), reset: action() };

  async mount(props = {}) {
    await super.mount({ count: Number(props.count || 0), step: Number(props.step || 1) });
  }

  increment(step = this.state.step) { this.state.count += Number(step || 1); }
  reset() { this.state.count = 0; }
}

const app = new FakeApp();
app.instance('view', createView({
  'live.benchmark-counter': ({ count, step }) => `<section><output>${count}</output><span>${step}</span></section>`,
}));
const runtime = new LiveRuntime(app, {
  secret: 'rawnode-live-cookbook-benchmark-secret-32-bytes',
  actions: { explicit: true, timeoutMs: 30_000 },
  batching: { enabled: true, maxActions: 128, maxConcurrency: 32 },
});
runtime.register('benchmark-counter', BenchmarkCounter);
app.instance('live', runtime);

const suiteDelay = monitorEventLoopDelay({ resolution: 10 });
suiteDelay.enable();
await new Promise((resolve) => setTimeout(resolve, 20));
const suiteStarted = performance.now();
const suiteCpu = process.cpuUsage();
const suiteHeapBefore = heapUsed();

try {
  await measureAsync('initial-server-render', 1, async () => {
    return await runtime.renderComponent('benchmark-counter', { count: 0, step: 1 }, { cid: 'bench-render-cold' });
  }, { category: 'server-render', cold: true });

  let warmRenderSequence = 0;
  await measureAsync('warm-server-render', 250, async () => {
    warmRenderSequence++;
    return await runtime.renderComponent('benchmark-counter', { count: warmRenderSequence, step: 1 }, { cid: `bench-render-${warmRenderSequence}` });
  }, { category: 'server-render', cold: false });

  const snapshotInput = {
    componentName: 'benchmark-counter',
    data: { count: 1, form: { title: 'Benchmark' } },
    props: { step: 1 },
    cid: 'benchmark-cid',
    userHash: 'user:benchmark',
    tenantId: 'tenant:benchmark',
    allowedActions: ['increment', 'reset'],
    rev: 7,
  };
  let signedSnapshot = null;
  await measureSync('signed-snapshot-create-and-sign', 10_000, () => {
    const snapshot = createSnapshot(snapshotInput);
    signedSnapshot = { snapshot, signature: signSnapshot({ secret: runtime.secret, snapshot }) };
    return signedSnapshot;
  }, { category: 'security' });

  const verifyFixture = signedSnapshot || (() => {
    const snapshot = createSnapshot(snapshotInput);
    return { snapshot, signature: signSnapshot({ secret: runtime.secret, snapshot }) };
  })();
  await measureSync('signed-snapshot-verify', 10_000, () => {
    const verified = verifySnapshot({
      secret: runtime.secret,
      snapshot: verifyFixture.snapshot,
      signature: verifyFixture.signature,
      componentName: 'benchmark-counter',
      cid: 'benchmark-cid',
      userHash: 'user:benchmark',
      tenantId: 'tenant:benchmark',
      requireScope: true,
    });
    if (!verified.ok) throw new Error(`Snapshot verification failed: ${verified.reason}`);
    return verified;
  }, { category: 'security' });

  await measureSync('protocol-normalize', 100_000, (index) => normalizeLivePacket([
    LIVE_PACKET.LIVE_ACTION,
    { operationId: `protocol-${index}`, action: 'increment', params: [1] },
  ]), { category: 'protocol' });

  const ledger = new LiveOperationLedger({ maxEntries: 120_000, ttlMs: 60_000 });
  await measureSync('operation-ledger-admit', 50_000, (index) => ledger.admit({
    operationId: `ledger-${index}`,
    input: { index },
    scope: { connectionId: 'bench' },
  }), { category: 'delivery' });
  ledger.close();

  const scheduler = new LiveActionScheduler({ maxConcurrent: 64, maxQueued: 20_000, maxQueuedPerKey: 2_000 });
  await measureAsync('action-scheduler-5000', 5_000, async (index) => {
    return await scheduler.schedule(`component-${index % 100}`, async () => index);
  }, { category: 'scheduler', componentKeys: 100, maxConcurrent: 64, launch: 'concurrent' }, { concurrent: true });
  await scheduler.close();

  const coldAction = await LiveTestCase.mount(app, 'benchmark-counter', { count: 0, step: 1 }, { cid: 'bench-action-cold' });
  await measureAsync('single-live-action', 1, async () => {
    await coldAction.call('increment');
    return coldAction.state();
  }, { category: 'server-action', cold: true });

  const sequential = await LiveTestCase.mount(app, 'benchmark-counter', { count: 0, step: 1 }, { cid: 'bench-actions-sequential' });
  await measureAsync('sequential-live-actions-100', 100, async () => {
    await sequential.call('increment');
    return sequential.state();
  }, { category: 'server-action', componentCount: 1 });

  const concurrentTests = await Promise.all(Array.from({ length: 100 }, (_, index) => LiveTestCase.mount(
    app,
    'benchmark-counter',
    { count: index, step: 1 },
    { cid: `bench-concurrent-${index}` },
  )));
  await measureAsync('concurrent-independent-components-100', 100, async (index) => {
    await concurrentTests[index].call('increment');
    return concurrentTests[index].state();
  }, { category: 'server-action', componentCount: 100, launch: 'concurrent' }, { concurrent: true });

  const batchFixture = await LiveTestCase.mount(app, 'benchmark-counter', { count: 0, step: 1 }, { cid: 'bench-server-batch' });
  batchFixture.connection.meta.protocolVersion = 3;
  batchFixture.connection.meta.capabilities = new Set([LIVE_CAPABILITY.ACTION_BATCHING]);
  let serverBatchSequence = 0;
  const actionsPerBatch = 32;
  await measureAsync('server-action-batch-32', 10, async () => {
    const batchIndex = serverBatchSequence++;
    const operations = Array.from({ length: actionsPerBatch }, (_, index) => ({
      name: 'benchmark-counter',
      cid: batchFixture.cid,
      action: 'increment',
      actionId: `server-batch:${batchIndex}:${index}`,
      operationId: `server-batch:${batchIndex}:${index}`,
      params: [1],
      renderId: `server-batch-render:${batchIndex}:${index}`,
      data: batchFixture.attrs.data,
      checksum: batchFixture.attrs.checksum,
      snapshot: batchFixture.attrs.snapshot,
      signature: batchFixture.attrs.signature,
    }));
    return await runtime.handleLiveBatch(batchFixture.connection, {
      batchId: `server-batch:${batchIndex}`,
      operations,
    });
  }, { category: 'batching', actionsPerBatch, totalActions: actionsPerBatch * 10 });

  const sentBatches = [];
  const bundler = new LiveRequestBundler({
    supportsBatch: () => true,
    sendBatch: async (packet) => {
      sentBatches.push(packet);
      return { results: packet.operations.map((operation) => ({ status: 'admitted', operationId: operation.operationId })) };
    },
    maxActions: 64,
    flushMode: 'manual',
  });
  const browserBatchOperations = 5_000;
  const browserBatchStarted = performance.now();
  const browserBatchCpu = process.cpuUsage();
  const browserBatchHeap = heapUsed();
  const pendingBatch = Array.from({ length: browserBatchOperations }, (_, index) => bundler.enqueue({
    operationId: `browser-batch-${index}`,
    componentId: `component-${index % 100}`,
    action: 'refresh',
    params: [index],
  }, { mode: 'parallel-safe' }));
  await bundler.flush();
  await Promise.all(pendingBatch);
  const browserBatchDuration = performance.now() - browserBatchStarted;
  results.push(resultRecord('browser-request-bundler', browserBatchOperations, browserBatchDuration, [], {
    category: 'batching',
    batches: sentBatches.length,
    averageActionsPerBatch: Number((browserBatchOperations / sentBatches.length).toFixed(2)),
  }, browserBatchHeap, browserBatchCpu));
  bundler.close();

  const streamDocument = new FakeDocument();
  const streamRoot = streamDocument.createElement('ul');
  streamRoot.setAttribute('data-rn-live-stream', 'rows');
  append(streamDocument, streamRoot);
  const streams = new LiveStreamController({ maxOperations: 2_000, maxHtmlBytes: 8 * 1024 * 1024 });
  streams.register('rows', streamRoot, { componentId: 'bench-stream-component' });
  const streamOperations = Array.from({ length: 1_000 }, (_, index) => ({
    op: 'append',
    key: String(index),
    html: `<li data-value="${index}">row-${index}</li>`,
  }));
  await measureAsync('stream-append-1000-rows', 1, async () => streams.apply({
    stream: 'rows',
    sequence: 1,
    operations: streamOperations,
  }, { componentId: 'bench-stream-component', root: streamRoot }), {
    category: 'streaming',
    rowCount: 1_000,
    environment: 'fake-dom',
  });
  results[results.length - 1].resultingNodes = streamRoot.children.length;
  results[results.length - 1].rowsPerSecond = throughput(streamRoot.children.length, results[results.length - 1].durationMs);
  streams.close();

  const patchDocument = new FakeDocument();
  const patchRoot = patchDocument.createElement('section');
  patchRoot.setAttribute('raw-live', '');
  patchRoot.setAttribute('data-rn-cid', 'bench-patch-component');
  patchRoot.setAttribute('data-rn-revision', '0');
  append(patchDocument, patchRoot);
  const patchGraph = new LiveComponentGraph();
  patchGraph.adopt(patchRoot, { id: 'bench-patch-component' });
  const patchPipeline = new LivePatchPipeline({
    graph: patchGraph,
    ownership: { scan() {} },
    domState: { capture() { return null; }, restore() {} },
    morph: {
      async patch(root, html) {
        root.setAttribute('data-benchmark-html-bytes', String(Buffer.byteLength(html)));
        return { root, strategy: 'benchmark-stub' };
      },
    },
    timeoutMs: 10_000,
  });
  let patchSequence = 0;
  await measureAsync('patch-pipeline-orchestration-1000', 1_000, async () => {
    patchSequence++;
    return await patchPipeline.apply({
      componentId: 'bench-patch-component',
      html: `<section data-rn-cid="bench-patch-component"><output>${patchSequence}</output></section>`,
      sequence: patchSequence,
      revision: patchSequence,
    });
  }, { category: 'dom-patch', environment: 'fake-dom-with-stub-morph', nativeDomRequiredForCertification: true });
  patchPipeline.close();
  await patchGraph.close();

  const discoveryDocument = new FakeDocument();
  for (let index = 0; index < 1_000; index++) {
    const root = discoveryDocument.createElement('article');
    root.setAttribute('raw-live', '');
    root.setAttribute('data-rn-cid', `discover-${index}`);
    append(discoveryDocument, root);
  }
  const discoveryGraph = new LiveComponentGraph();
  await measureSync('component-discovery-1000', 1, () => discoveryGraph.scan(discoveryDocument), {
    category: 'component-ownership',
    roots: 1_000,
    environment: 'fake-dom',
  });
  await discoveryGraph.close();

  const commandRegistry = new LiveCommandRegistry();
  commandRegistry.register('benchmark.noop', ({ payload }) => payload.value);
  const commandExecutor = new LiveCommandExecutor({ registry: commandRegistry, timeoutMs: 5_000 });
  const commandRoot = new FakeDocument().createElement('section');
  await measureAsync('safe-browser-command-execution', 5_000, async (index) => commandExecutor.executeOne({
    name: 'benchmark.noop',
    payload: { value: index },
  }, { root: commandRoot }), { category: 'browser-command', environment: 'node-fake-dom' });
  commandExecutor.close();
  commandRegistry.close();

  const memoryStore = new MemoryLiveStateStore({ maxHistory: 4 });
  await measureAsync('memory-state-put-get', 2_000, async (index) => {
    const key = `memory:${index}`;
    await memoryStore.put(key, { count: index, tenantId: `tenant-${index % 10}` });
    return await memoryStore.get(key);
  }, { category: 'state', driver: 'memory' });
  await memoryStore.close();

  const fakeRedis = new FakeRedis();
  const redisStore = new RedisLiveStateStore(fakeRedis, { prefix: 'bench:live:' });
  await measureAsync('redis-state-put-get-fake', 1_000, async (index) => {
    const key = `redis:${index}`;
    await redisStore.put(key, { count: index, tenantId: `tenant-${index % 10}` });
    return await redisStore.get(key);
  }, { category: 'state', driver: 'source-compatible-fake-redis', realRedisRequiredForCertification: true });
  await redisStore.close();

  const signalConnection = new FakeLiveConnection({ id: 'bench-signal-connection' });
  let signalBroadcasts = 0;
  await measureAsync('room-signal-broadcast', 2_000, async (index) => runtime.handleDispatchSignal(
    signalConnection,
    { room: 'public.benchmark', event: 'benchmark:update', data: { index } },
    () => { signalBroadcasts++; },
  ), { category: 'broadcast', broadcasts: 2_000 });
  if (signalBroadcasts !== 2_010) throw new Error(`Expected 2010 signal broadcasts including warmup, received ${signalBroadcasts}.`);

  const clusterBus = new Map();
  let clusterReceived = 0;
  const sender = new LiveCluster({
    redis: new FakeClusterRedis(clusterBus),
    channel: 'bench:live:cluster',
    nodeId: 'bench-sender',
    runtime: { onClusterBroadcast() {} },
  });
  const receiver = new LiveCluster({
    redis: new FakeClusterRedis(clusterBus),
    channel: 'bench:live:cluster',
    nodeId: 'bench-receiver',
    runtime: { metrics: { inc() {} }, onClusterBroadcast() { clusterReceived++; } },
  });
  await sender.start();
  await receiver.start();
  await measureAsync('cluster-fanout-fake-pubsub', 1_000, async (index) => sender.broadcast(
    'tenant.benchmark.room',
    'benchmark:update',
    { index },
  ), { category: 'cluster', topology: 'in-process-fake-pubsub', realMultiNodeRequiredForCertification: true });
  if (clusterReceived !== 1_010) throw new Error(`Expected 1010 cluster broadcasts including warmup, received ${clusterReceived}.`);
  await sender.stop();
  await receiver.stop();

  const resume = new LiveResumeRegistry({ secret: 'benchmark-resume-secret', maxEntries: 10_000, ttlMs: 60_000 });
  const resumeConnection = new FakeLiveConnection({ id: 'bench-resume-connection' });
  await measureSync('resume-token-issue-resolve', 5_000, (index) => {
    const issued = resume.issue(resumeConnection, {
      protocolVersion: 3,
      capabilities: ['action-batching', 'operation-status'],
      rooms: ['public.benchmark'],
      operationIds: [`resume-operation-${index}`],
      identityHash: 'user:benchmark',
      tenantId: 'tenant:benchmark',
    });
    const resolved = resume.resolve(issued.token);
    if (!resolved.ok) throw new Error(`Resume resolution failed: ${resolved.reason}`);
    return resolved;
  }, { category: 'resume', scope: 'same-process' });
  resume.close();

  await measureRetainedMemory('memory-per-mounted-component', 5_000, async (index) => {
    const component = new BenchmarkCounter({
      app,
      live: runtime,
      name: 'benchmark-counter',
      cid: `memory-component-${index}`,
    });
    await component.mount({ count: index, step: 1 });
    return component;
  }, async (components) => {
    await Promise.allSettled(components.map((component) => component.destroy()));
  }, { category: 'memory', unit: 'mounted-component' });

  await measureRetainedMemory('memory-per-shared-transport-owner', 1_000, async (index) => new LiveClientTransport(
    'ws://rawnode.local/realtime',
    { namespace: '/live', authPoolKey: 'shared-benchmark-identity', heartbeat: { enabled: false }, ownerIndex: index },
  ), async (transports) => {
    for (const transport of transports) transport.close();
  }, { category: 'memory', unit: 'transport-owner', physicalSockets: 1, networkOpened: false });

  await measureRetainedMemory('memory-per-unique-transport-record', 250, async (index) => new LiveClientTransport(
    'ws://rawnode.local/realtime',
    { namespace: '/live', authPoolKey: `unique-benchmark-${index}`, heartbeat: { enabled: false } },
  ), async (transports) => {
    for (const transport of transports) transport.close();
  }, { category: 'memory', unit: 'pooled-transport-record', physicalSockets: 250, networkOpened: false });
} finally {
  await runtime.close();
  await new Promise((resolve) => setTimeout(resolve, 20));
  suiteDelay.disable();
}

const suiteDurationMs = performance.now() - suiteStarted;
const suiteCpuDelta = process.cpuUsage(suiteCpu);
const suiteHeapAfter = heapUsed();
const output = {
  schemaVersion: 2,
  generatedAt: new Date().toISOString(),
  environment: {
    node: process.version,
    v8: process.versions.v8,
    platform: process.platform,
    release: os.release(),
    arch: process.arch,
    cpuModel: os.cpus()[0]?.model || null,
    cpuCount: os.cpus().length,
    totalMemoryBytes: os.totalmem(),
    freeMemoryBytes: os.freemem(),
    gcExposed: typeof globalThis.gc === 'function',
  },
  methodology: {
    timer: 'performance.now()',
    latencySamplesPerScenario: 1_000,
    percentiles: ['p50', 'p95', 'p99'],
    warmupOperations: 10,
    memory: 'process.memoryUsage().heapUsed; retained deltas are approximate and GC-dependent',
    eventLoop: 'node:perf_hooks monitorEventLoopDelay for complete suite',
  },
  suite: {
    durationMs: round(suiteDurationMs),
    cpuUserMicros: suiteCpuDelta.user,
    cpuSystemMicros: suiteCpuDelta.system,
    heapDeltaBytes: suiteHeapAfter - suiteHeapBefore,
    eventLoopDelayMs: delaySnapshot(suiteDelay),
  },
  results,
  validationBoundaries,
};

process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);

async function measureSync(name, iterations, operation, metadata = {}, options = {}) {
  const warmup = options.warmup === false ? 0 : Math.min(10, Math.floor(iterations / 10));
  for (let index = 0; index < warmup; index++) operation(index);
  maybeGc();
  const heapBefore = heapUsed();
  const cpuBefore = process.cpuUsage();
  const samples = [];
  const sampleEvery = Math.max(1, Math.floor(iterations / 1_000));
  const started = performance.now();
  let last;
  for (let index = 0; index < iterations; index++) {
    if (index % sampleEvery === 0 && samples.length < 1_000) {
      const sampleStarted = performance.now();
      last = operation(index);
      samples.push(performance.now() - sampleStarted);
    } else {
      last = operation(index);
    }
  }
  const durationMs = performance.now() - started;
  results.push(resultRecord(name, iterations, durationMs, samples, metadata, heapBefore, cpuBefore, last));
  return last;
}

async function measureAsync(name, iterations, operation, metadata = {}, options = {}) {
  const warmup = options.warmup === false ? 0 : Math.min(10, Math.floor(iterations / 10));
  for (let index = 0; index < warmup; index++) await operation(index);
  maybeGc();
  const heapBefore = heapUsed();
  const cpuBefore = process.cpuUsage();
  const samples = [];
  const sampleEvery = Math.max(1, Math.floor(iterations / 1_000));
  const started = performance.now();
  let last;

  if (options.concurrent) {
    const work = Array.from({ length: iterations }, async (_, index) => {
      if (index % sampleEvery === 0 && samples.length < 1_000) {
        const sampleStarted = performance.now();
        const value = await operation(index);
        samples.push(performance.now() - sampleStarted);
        return value;
      }
      return await operation(index);
    });
    const values = await Promise.all(work);
    last = values[values.length - 1];
  } else {
    for (let index = 0; index < iterations; index++) {
      if (index % sampleEvery === 0 && samples.length < 1_000) {
        const sampleStarted = performance.now();
        last = await operation(index);
        samples.push(performance.now() - sampleStarted);
      } else {
        last = await operation(index);
      }
    }
  }

  const durationMs = performance.now() - started;
  results.push(resultRecord(name, iterations, durationMs, samples, metadata, heapBefore, cpuBefore, last));
  return last;
}

async function measureRetainedMemory(name, count, create, cleanup, metadata = {}) {
  maybeGc();
  const heapBefore = heapUsed();
  const cpuBefore = process.cpuUsage();
  const started = performance.now();
  const retained = [];
  for (let index = 0; index < count; index++) retained.push(await create(index));
  maybeGc();
  const heapRetained = heapUsed();
  const durationMs = performance.now() - started;
  const cpuDelta = process.cpuUsage(cpuBefore);
  results.push({
    name,
    category: metadata.category || 'memory',
    iterations: count,
    durationMs: round(durationMs),
    opsPerSecond: throughput(count, durationMs),
    heapDeltaBytes: heapRetained - heapBefore,
    approximateBytesPerUnit: Math.round((heapRetained - heapBefore) / Math.max(1, count)),
    cpuUserMicros: cpuDelta.user,
    cpuSystemMicros: cpuDelta.system,
    ...metadata,
  });
  await cleanup(retained);
  retained.length = 0;
  maybeGc();
}

function resultRecord(name, iterations, durationMs, samples, metadata, heapBefore, cpuBefore, last = undefined) {
  const cpuDelta = process.cpuUsage(cpuBefore);
  const sorted = samples.filter(Number.isFinite).sort((left, right) => left - right);
  return {
    name,
    category: metadata.category || 'implementation',
    iterations,
    durationMs: round(durationMs),
    opsPerSecond: throughput(iterations, durationMs),
    p50Ms: percentile(sorted, 0.50),
    p95Ms: percentile(sorted, 0.95),
    p99Ms: percentile(sorted, 0.99),
    sampleCount: sorted.length,
    heapDeltaBytes: heapUsed() - heapBefore,
    cpuUserMicros: cpuDelta.user,
    cpuSystemMicros: cpuDelta.system,
    resultBytes: estimateResultBytes(last),
    ...metadata,
  };
}

function percentile(sorted, percentileValue) {
  if (!sorted.length) return null;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * percentileValue) - 1));
  return round(sorted[index]);
}

function throughput(iterations, durationMs) {
  return durationMs > 0 ? Math.round(iterations / (durationMs / 1_000)) : null;
}

function estimateResultBytes(value) {
  if (value == null) return 0;
  try { return Buffer.byteLength(typeof value === 'string' ? value : JSON.stringify(value)); }
  catch { return null; }
}

function delaySnapshot(histogram) {
  const toMs = (value) => Number.isFinite(value) ? round(value / 1e6) : null;
  return {
    min: !Number.isFinite(histogram.min) || histogram.min > 1e15 ? null : toMs(histogram.min),
    mean: Number.isFinite(histogram.mean) ? toMs(histogram.mean) : null,
    max: Number.isFinite(histogram.max) && histogram.max > 0 ? toMs(histogram.max) : null,
    p50: toMs(histogram.percentile(50)),
    p95: toMs(histogram.percentile(95)),
    p99: toMs(histogram.percentile(99)),
  };
}

function heapUsed() { return process.memoryUsage().heapUsed; }
function maybeGc() { try { globalThis.gc?.(); } catch {} }
function round(value) { return Number(Number(value).toFixed(3)); }
