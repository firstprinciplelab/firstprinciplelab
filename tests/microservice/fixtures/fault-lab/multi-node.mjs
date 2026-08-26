#!/usr/bin/env node
'use strict';

import { fork } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const directory = path.dirname(fileURLToPath(import.meta.url));
const runtimeRoot = await locateRuntimeRoot(directory);
const runtime = await import(pathToFileURL(path.join(runtimeRoot, 'src/microservice/index.js')).href);
const {
  ContractRegistry,
  EndpointSelector,
  EnvelopeSigner,
  HttpTransportAdapter,
  ResilienceManager,
  ServiceClientFactory,
  ServiceDiscovery,
  ServiceTrustStore,
  StaticServiceRegistry,
  TransportRegistry,
  defineService,
  resolveMicroserviceCompatibilityProfile,
} = runtime;
const workerFile = path.join(directory, 'worker.mjs');


async function locateRuntimeRoot(start) {
  let current = path.resolve(start);
  for (let depth = 0; depth < 12; depth++) {
    for (const candidate of [current, path.join(current, 'overlay')]) {
      try {
        await access(path.join(candidate, 'src/microservice/index.js'));
        return candidate;
      } catch {}
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new Error(`Unable to locate RawNode Microservice runtime from ${start}.`);
}

export async function runFaultLab(options = {}) {
  const startedAt = Date.now();
  const key = options.key || randomBytes(32);
  const scenarios = {};

  scenarios.processCrashFailover = await runProcessCrashFailover({ key });
  scenarios.lostResponseDeduplication = await runLostResponseDeduplication({ key });

  return Object.freeze({
    schema: 'rawnode.microservice.fault-lab/v1',
    version: '1.1.0',
    ok: Object.values(scenarios).every((scenario) => scenario.ok),
    startedAt,
    completedAt: Date.now(),
    durationMs: Date.now() - startedAt,
    node: process.versions.node,
    topology: 'two independent child processes over native loopback HTTP',
    scenarios,
    limitations: [
      'This lab uses real operating-system processes and sockets on one host; it is not a cross-machine network-partition test.',
      'Redis and RawMongo outage suites are separately environment-gated and require those services to be supplied by the deployment laboratory.',
    ],
  });
}

async function runProcessCrashFailover({ key }) {
  const root = await mkdtemp(path.join(tmpdir(), 'rawnode-ms-crash-'));
  const workers = [];
  try {
    const first = await spawnWorker({ root, key, workerId: 'crash-primary' });
    const second = await spawnWorker({ root, key, workerId: 'crash-secondary' });
    workers.push(first, second);

    await crash(first.child);
    const harness = createClientHarness({ key, workers: [first, second] });
    const value = await harness.client.reflect(
      { value: 'survived-process-crash' },
      { timeoutMs: 5_000, maxAttempts: 3 },
    );

    const calls = harness.transport.calls.map(summarizeCall);
    const selector = harness.selector.snapshot();
    const primary = selector.endpoints[first.workerId] || {};
    const assertions = {
      retried: calls.length >= 2,
      firstEndpointWasCrashedProcess: calls[0]?.instanceId === first.workerId,
      completedOnHealthyProcess: value?.workerId === second.workerId,
      logicalMessageIdentityStable: unique(calls.map((call) => call.messageId)).length === 1,
      attemptIdentityAdvanced: unique(calls.map((call) => call.attemptId)).length === calls.length,
      failedEndpointEjected: Number(primary.ejectedUntil || 0) > Date.now(),
    };

    await harness.close();
    return Object.freeze({
      ok: Object.values(assertions).every(Boolean),
      failure: 'selected service process exited before connection establishment',
      result: value,
      calls,
      selector: {
        strategy: selector.strategy,
        stats: selector.stats,
        primary: selector.endpoints[first.workerId] || null,
        secondary: selector.endpoints[second.workerId] || null,
      },
      assertions,
    });
  } finally {
    await closeWorkers(workers);
    await rm(root, { recursive: true, force: true });
  }
}

async function runLostResponseDeduplication({ key }) {
  const root = await mkdtemp(path.join(tmpdir(), 'rawnode-ms-response-loss-'));
  const workers = [];
  try {
    const first = await spawnWorker({ root, key, workerId: 'response-primary', dropResponseOnce: true });
    const second = await spawnWorker({ root, key, workerId: 'response-secondary' });
    workers.push(first, second);

    const harness = createClientHarness({ key, workers: [first, second] });
    const value = await harness.client.reflect(
      { value: 'executed-once-despite-lost-response' },
      { timeoutMs: 5_000, maxAttempts: 3 },
    );
    const calls = harness.transport.calls.map(summarizeCall);
    const executions = await readJsonLines(path.join(root, 'executions.jsonl'));
    const traceIds = calls.map((call) => call.traceparent?.split('-')?.[1] || null);

    const assertions = {
      retriedAfterOutcomeUnknown: calls.length === 2,
      crossedProcessBoundary: calls[0]?.instanceId !== calls[1]?.instanceId,
      logicalMessageIdentityStable: unique(calls.map((call) => call.messageId)).length === 1,
      requestIdentityStable: unique(calls.map((call) => call.requestId)).length === 1,
      correlationIdentityStable: unique(calls.map((call) => call.correlationId)).length === 1,
      traceIdentityStable: unique(traceIds).length === 1,
      attemptIdentityAdvanced: unique(calls.map((call) => call.attemptId)).length === 2,
      handlerExecutedExactlyOnce: executions.length === 1,
      duplicateReturnedOriginalResult: value?.workerId === first.workerId,
      originalAttemptPreservedInResult: value?.attemptId === calls[0]?.attemptId,
    };

    await harness.close();
    return Object.freeze({
      ok: Object.values(assertions).every(Boolean),
      failure: 'primary process committed the operation and then lost the HTTP response',
      result: value,
      calls,
      executions,
      assertions,
    });
  } finally {
    await closeWorkers(workers);
    await rm(root, { recursive: true, force: true });
  }
}

function createClientHarness({ key, workers }) {
  const profile = resolveMicroserviceCompatibilityProfile('enterprise');
  const definition = createDefinition();
  const contracts = new ContractRegistry({ freeze: false });
  contracts.register(definition);
  const registry = new StaticServiceRegistry({
    [definition.name]: workers.map((worker) => ({
      instanceId: worker.workerId,
      version: definition.version,
      contractHash: definition.contractHash,
      state: 'ready',
      endpoints: {
        http: {
          url: `http://127.0.0.1:${worker.port}`,
          path: '/',
        },
      },
    })),
  });
  const discovery = new ServiceDiscovery(registry, {
    cacheTtlMs: 0,
    staleWhileRevalidateMs: 0,
    negativeTtlMs: 0,
    required: true,
    failClosed: true,
    allowStale: false,
  });
  const selector = new EndpointSelector({
    strategy: 'round-robin',
    localFirst: false,
    healthEjectionMs: 30_000,
    allowEjectedFallback: false,
  });
  const transport = new RecordingHttpTransport({
    path: '/',
    keepAlive: false,
    maxSockets: 16,
    timeoutMs: 5_000,
    maxResponseBytes: 1024 * 1024,
  });
  const transports = new TransportRegistry();
  transports.register(transport);
  const resilience = new ResilienceManager({
    retry: {
      enabled: true,
      maxAttempts: 3,
      baseDelayMs: 5,
      maxDelayMs: 20,
      jitter: 0,
      budget: { capacity: 100, refillPerSecond: 100 },
    },
    circuit: {
      enabled: true,
      minimumRequests: 100,
      failureThreshold: 1,
      slowThresholdMs: 10_000,
      slowThreshold: 1,
      windowMs: 30_000,
      openMs: 100,
      halfOpenMaxCalls: 1,
    },
    bulkhead: { enabled: true, maxConcurrent: 16, maxQueued: 16, queueTimeoutMs: 1_000 },
  });
  const trust = new ServiceTrustStore({ fault: { secret: key } }, { minimumBytes: 32 });
  const signer = new EnvelopeSigner({
    keyId: 'fault',
    key,
    trust,
    requireSignatures: true,
    minimumKeyBytes: 32,
    replayTtlMs: 60_000,
  });
  const factory = new ServiceClientFactory({
    contracts,
    discovery,
    transports,
    selector,
    resilience,
    signer,
    profile,
    defaults: { timeoutMs: 5_000, preferLocal: false, allowEjectedFallback: false },
    sourceService: 'fault.lab.client',
  });

  return {
    client: factory.client(definition.name),
    transport,
    selector,
    async close() {
      factory.clear();
      resilience.close();
      await Promise.allSettled([transports.close(), discovery.close(), registry.close()]);
    },
  };
}

class RecordingHttpTransport extends HttpTransportAdapter {
  constructor(options = {}) {
    super(options);
    this.calls = [];
  }

  async call(instance, envelope, options = {}) {
    this.calls.push({
      instanceId: instance.instanceId,
      messageId: envelope.id,
      attemptId: envelope.attemptId,
      requestId: envelope.requestId,
      correlationId: envelope.correlationId,
      traceparent: envelope.traceparent,
      attempt: envelope.attempt,
      contractHash: envelope.contractHash,
      serviceVersion: envelope.serviceVersion,
      operationVersion: envelope.operationVersion,
    });
    return await super.call(instance, envelope, options);
  }
}

function createDefinition() {
  return defineService('fault.echo', {
    version: '1.0.0',
    operations: {
      reflect: {
        kind: 'query',
        version: '1.0.0',
        delivery: 'request-ack',
        transports: ['http'],
        retry: { enabled: true, maxAttempts: 3 },
      },
    },
  });
}

async function spawnWorker({ root, key, workerId, dropResponseOnce = false }) {
  const child = fork(workerFile, [], {
    cwd: directory,
    env: {
      ...process.env,
      WORKER_ID: workerId,
      FAULT_LAB_ROOT: root,
      MICROSERVICE_KEY_BASE64: Buffer.from(key).toString('base64'),
      DROP_RESPONSE_ONCE: dropResponseOnce ? '1' : '0',
    },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    execArgv: [],
  });
  const stdout = [];
  const stderr = [];
  child.stdout?.on('data', (chunk) => stdout.push(String(chunk)));
  child.stderr?.on('data', (chunk) => stderr.push(String(chunk)));

  const ready = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Worker '${workerId}' did not become ready.`)), 10_000);
    const onMessage = (message) => {
      if (message?.type !== 'ready') return;
      clearTimeout(timeout);
      cleanup();
      resolve(message);
    };
    const onExit = (code, signal) => {
      clearTimeout(timeout);
      cleanup();
      reject(new Error(`Worker '${workerId}' exited before readiness (${code ?? signal}).\n${stderr.join('')}`));
    };
    const cleanup = () => {
      child.off('message', onMessage);
      child.off('exit', onExit);
    };
    child.on('message', onMessage);
    child.once('exit', onExit);
  });

  return {
    child,
    workerId,
    port: ready.port,
    contractHash: ready.contractHash,
    stdout,
    stderr,
  };
}

async function crash(child) {
  if (!child || child.exitCode != null || child.signalCode != null) return;
  child.send?.({ type: 'crash' });
  await waitForExit(child, 5_000);
}

async function closeWorkers(workers) {
  await Promise.allSettled(workers.map(async ({ child }) => {
    if (!child || child.exitCode != null || child.signalCode != null) return;
    child.send?.({ type: 'close' });
    try { await waitForExit(child, 2_000); }
    catch {
      child.kill('SIGKILL');
      await waitForExit(child, 2_000).catch(() => {});
    }
  }));
}

function waitForExit(child, timeoutMs) {
  if (child.exitCode != null || child.signalCode != null) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.off('exit', onExit);
      reject(new Error(`Timed out waiting for process ${child.pid} to exit.`));
    }, timeoutMs);
    const onExit = () => {
      clearTimeout(timer);
      resolve();
    };
    child.once('exit', onExit);
  });
}

async function readJsonLines(file) {
  try {
    return (await readFile(file, 'utf8'))
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
}

function summarizeCall(call) {
  return {
    instanceId: call.instanceId,
    messageId: call.messageId,
    attemptId: call.attemptId,
    requestId: call.requestId,
    correlationId: call.correlationId,
    traceparent: call.traceparent,
    attempt: call.attempt,
    contractHash: call.contractHash,
    serviceVersion: call.serviceVersion,
    operationVersion: call.operationVersion,
  };
}

function unique(values) { return [...new Set(values)]; }

const invokedDirectly = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const output = await runFaultLab();
  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
  if (!output.ok) process.exitCode = 1;
}
