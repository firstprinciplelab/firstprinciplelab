'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ContractRegistry,
  EndpointSelector,
  EnvelopeSigner,
  HttpTransportAdapter,
  MemoryServiceRegistry,
  MicroserviceClient,
  ResilienceManager,
  ServiceDiscovery,
  ServiceInstance,
  ServiceTrustStore,
  TransportRegistry,
  defineService,
  resolveMicroserviceCompatibilityProfile,
} from '../../src/microservice/index.js';

const fixture = fileURLToPath(new URL('./fixtures/http-service-node.mjs', import.meta.url));
const keyId = 'multi-node-test-v1';
const key = '0123456789abcdef0123456789abcdef';

const definition = defineService('remote-service', {
  version: '1.0.0',
  operations: {
    find: {
      kind: 'query',
      version: '1.0.0',
      delivery: 'request-ack',
      transports: ['http'],
      retry: { enabled: true, maxAttempts: 2 },
    },
    mutate: {
      kind: 'command',
      version: '1.0.0',
      idempotent: false,
      delivery: 'at-most-once',
      idempotency: { required: false },
      transports: ['http'],
      retry: { enabled: true, maxAttempts: 2 },
    },
  },
});

test('actual process failure is ejected and an idempotent HTTP query fails over to a healthy node', async (t) => {
  const nodeA = await spawnNode({ name: 'node-a' });
  const nodeB = await spawnNode({ name: 'node-b' });
  t.after(async () => { await stopNode(nodeA); await stopNode(nodeB); });

  assert.equal(nodeA.contractHash, definition.contractHash);
  assert.equal(nodeB.contractHash, definition.contractHash);

  const system = await createClientSystem([
    remoteInstance('node-a', nodeA.port),
    remoteInstance('node-b', nodeB.port),
  ]);
  t.after(() => system.close());

  // Keep the stale lease in discovery and terminate the actual process. This
  // models abrupt node death before registry expiry.
  nodeA.child.kill('SIGKILL');
  await onceExit(nodeA.child);

  const result = await system.client.call('find', { id: 42 });
  assert.equal(result.node, 'node-b');
  assert.deepEqual(result.payload, { id: 42 });
  assert.equal(system.selector.snapshot().stats.failures, 1);
  assert.equal(system.selector.snapshot().stats.successes, 1);
});

test('an outcome-unknown non-idempotent command is not replayed on a second process', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'rawnode-ms-multiprocess-'));
  const primaryFile = path.join(directory, 'primary.jsonl');
  const backupFile = path.join(directory, 'backup.jsonl');
  const primary = await spawnNode({
    name: 'primary',
    mode: 'drop-after-side-effect',
    sideEffectFile: primaryFile,
  });
  const backup = await spawnNode({ name: 'backup', sideEffectFile: backupFile });
  t.after(async () => {
    await stopNode(primary);
    await stopNode(backup);
    await rm(directory, { recursive: true, force: true });
  });

  const system = await createClientSystem([
    remoteInstance('a-primary', primary.port),
    remoteInstance('b-backup', backup.port),
  ]);
  t.after(() => system.close());

  await assert.rejects(
    () => system.client.call('mutate', { orderId: 'order-1' }),
    { code: 'MICROSERVICE_OUTCOME_UNKNOWN' },
  );

  await new Promise((resolve) => setTimeout(resolve, 50));
  const primaryRows = await lines(primaryFile);
  const backupRows = await lines(backupFile);
  assert.equal(primaryRows.length, 1);
  assert.equal(primaryRows[0].payload.orderId, 'order-1');
  assert.equal(backupRows.length, 0);
  assert.equal(system.selector.snapshot().stats.failures, 1);
});

async function createClientSystem(instances) {
  const contracts = new ContractRegistry();
  contracts.register(definition);
  const registry = new MemoryServiceRegistry({ leaseTtlMs: 60_000 });
  for (const instance of instances) await registry.register(instance, { ttlMs: 60_000 });
  const discovery = new ServiceDiscovery(registry, {
    cacheTtlMs: 0,
    negativeTtlMs: 0,
    failClosed: true,
    allowStale: false,
    includeDegraded: false,
    requireServiceVersion: true,
    requireContractHash: true,
    versionPolicy: 'exact',
  });
  const selector = new EndpointSelector({
    strategy: 'round-robin',
    localFirst: false,
    healthEjectionMs: 30_000,
    allowEjectedFallback: false,
  });
  const resilience = new ResilienceManager({
    retry: {
      enabled: true,
      maxAttempts: 2,
      baseDelayMs: 0,
      maxDelayMs: 0,
      jitter: 0,
      budget: { capacity: 100, refillPerSecond: 100 },
    },
    circuit: { enabled: false },
    bulkhead: { enabled: false },
  });
  const transports = new TransportRegistry();
  transports.register(new HttpTransportAdapter({ maxSockets: 8, maxResponseBytes: 1024 * 1024 }));
  const trust = new ServiceTrustStore({ [keyId]: { secret: key } }, { minimumBytes: 32 });
  const signer = new EnvelopeSigner({
    keyId,
    key,
    trust,
    minimumKeyBytes: 32,
    requireSignatures: true,
  });
  const profile = resolveMicroserviceCompatibilityProfile('enterprise');
  const client = new MicroserviceClient('remote-service', {
    contracts,
    discovery,
    transports,
    selector,
    resilience,
    signer,
    profile,
    defaults: {
      timeoutMs: 2_000,
      preferLocal: false,
      allowEjectedFallback: false,
    },
    sourceService: 'multi-process-test',
  });

  return {
    client,
    selector,
    async close() {
      await discovery.close();
      await transports.close();
      resilience.close();
      await registry.close();
    },
  };
}

function remoteInstance(name, port) {
  return new ServiceInstance({
    service: definition.name,
    instanceId: name,
    version: definition.version,
    contractHash: definition.contractHash,
    state: 'ready',
    endpoints: { http: { host: '127.0.0.1', port } },
  });
}

function spawnNode(options = {}) {
  return new Promise((resolve, reject) => {
    const child = fork(fixture, [], {
      env: {
        ...process.env,
        RAWNODE_TEST_NODE: options.name || 'node',
        RAWNODE_TEST_MODE: options.mode || 'healthy',
        RAWNODE_TEST_SIDE_EFFECT: options.sideEffectFile || '',
        RAWNODE_TEST_KEY: key,
      },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`Timed out starting child node.\n${stderr}`));
    }, 5_000);
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('message', (message) => {
      if (message?.type !== 'ready') return;
      clearTimeout(timer);
      resolve({ child, port: message.port, contractHash: message.contractHash, stderr: () => stderr });
    });
    child.once('exit', (code, signal) => {
      if (timer) {
        clearTimeout(timer);
        reject(new Error(`Child exited before readiness (${code ?? signal}).\n${stderr}`));
      }
    });
  });
}

async function stopNode(node) {
  if (!node?.child || node.child.exitCode != null || node.child.signalCode != null) return;
  const exit = onceExit(node.child);
  node.child.send?.({ type: 'close' });
  const timer = setTimeout(() => node.child.kill('SIGKILL'), 1_000);
  timer.unref?.();
  await exit.catch(() => {});
  clearTimeout(timer);
}

function onceExit(child) {
  if (child.exitCode != null || child.signalCode != null) return Promise.resolve();
  return new Promise((resolve) => child.once('exit', resolve));
}

async function lines(file) {
  try {
    return (await readFile(file, 'utf8'))
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
}
