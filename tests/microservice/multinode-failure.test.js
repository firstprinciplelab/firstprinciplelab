'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  MicroserviceManager,
  defineService,
} from '../../src/microservice/index.js';

const WORKER = fileURLToPath(new URL('./fixtures/multinode-worker.mjs', import.meta.url));
const KEY = '0123456789abcdef0123456789abcdef';

function definition() {
  return defineService('failure-lab', {
    version: '1.0.0',
    operations: {
      find: {
        kind: 'query',
        delivery: 'request-ack',
        transports: ['http'],
        retry: { enabled: true, maxAttempts: 2 },
      },
      mutate: {
        kind: 'command',
        idempotent: false,
        delivery: 'at-most-once',
        idempotency: { required: false },
        transports: ['http'],
        retry: { enabled: true, maxAttempts: 2 },
      },
    },
  });
}

async function spawnWorker(mode) {
  const child = fork(WORKER, [], {
    env: { ...process.env, RAWNODE_TEST_MODE: mode, RAWNODE_TEST_KEY: KEY },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  const messages = [];
  child.on('message', (message) => messages.push(message));
  let stderr = '';
  child.stderr?.on('data', (chunk) => { stderr += chunk; });
  const ready = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`worker startup timed out: ${stderr}`)), 5_000);
    const onMessage = (message) => {
      if (message?.type !== 'ready') return;
      clearTimeout(timer);
      child.off('exit', onExit);
      resolve(message);
    };
    const onExit = (code) => {
      clearTimeout(timer);
      child.off('message', onMessage);
      reject(new Error(`worker exited before ready (${code}): ${stderr}`));
    };
    child.on('message', onMessage);
    child.once('exit', onExit);
  });
  return {
    child,
    ready,
    messages,
    async close() {
      if (child.exitCode != null || child.killed) return;
      child.send?.({ type: 'shutdown' });
      await Promise.race([
        new Promise((resolve) => child.once('exit', resolve)),
        new Promise((resolve) => setTimeout(resolve, 1_000)),
      ]);
      if (child.exitCode == null) child.kill('SIGKILL');
    },
  };
}

function createClientFabric(service, workers) {
  return new MicroserviceManager({
    configuration: {
      profile: 'enterprise',
      autoStart: false,
      definitionFiles: [],
      registration: { enabled: false },
      contracts: { freeze: false, compatibility: 'major' },
      discovery: {
        driver: 'static',
        required: false,
        cacheTtlMs: 0,
        negativeTtlMs: 0,
        static: {
          [service.name]: workers.map(({ ready }, index) => ({
            instanceId: `worker-${index + 1}`,
            version: service.version,
            contractHash: service.contractHash,
            endpoints: { http: { url: `http://127.0.0.1:${ready.port}` } },
          })),
        },
      },
      clients: {
        balancer: 'round-robin',
        localFirst: false,
        healthEjectionMs: 1_000,
      },
      retry: { maxAttempts: 2, baseDelayMs: 0, maxDelayMs: 0, jitter: 0 },
      security: { keyId: 'test', key: KEY },
      idempotency: { driver: 'memory' },
      inbox: { driver: 'memory' },
      workflows: { driver: 'memory' },
      deadLetters: { driver: 'memory' },
      events: { enabled: false },
      http: { enabled: true, exposeInternalRoutes: false },
    },
  });
}

test('real process failure before response is retried on another healthy node for a query', async (t) => {
  const crashing = await spawnWorker('crash-on-request');
  const healthy = await spawnWorker('normal');
  t.after(() => Promise.allSettled([crashing.close(), healthy.close()]));

  const service = definition();
  assert.equal(crashing.ready.contractHash, service.contractHash);
  assert.equal(healthy.ready.contractHash, service.contractHash);
  const fabric = createClientFabric(service, [crashing, healthy]);
  t.after(() => fabric.close());
  fabric.registerService(service, {});
  await fabric.start();

  const result = await fabric.call('failure-lab', 'find', { id: 7 });
  assert.equal(result.found, true);
  assert.deepEqual(result.payload, { id: 7 });
  assert.ok(crashing.messages.some((message) => message.type === 'crashing'));
  assert.equal(
    healthy.messages.filter((message) => message.type === 'executed' && message.operation === 'find').length,
    1,
  );
});

test('outcome-unknown non-idempotent at-most-once command is not retried on a second node', async (t) => {
  const dropping = await spawnWorker('drop-after-dispatch');
  const healthy = await spawnWorker('normal');
  t.after(() => Promise.allSettled([dropping.close(), healthy.close()]));

  const service = definition();
  const fabric = createClientFabric(service, [dropping, healthy]);
  t.after(() => fabric.close());
  fabric.registerService(service, {});
  await fabric.start();

  await assert.rejects(
    () => fabric.call('failure-lab', 'mutate', { value: 9 }),
    (error) => error?.code === 'MICROSERVICE_OUTCOME_UNKNOWN'
      && error?.delivery === 'outcomeUnknown',
  );
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(
    dropping.messages.filter((message) => message.type === 'executed' && message.operation === 'mutate').length,
    1,
  );
  assert.equal(
    healthy.messages.filter((message) => message.type === 'executed' && message.operation === 'mutate').length,
    0,
  );
});
