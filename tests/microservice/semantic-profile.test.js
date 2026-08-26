'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MicroserviceManager,
  SemanticProfileEnforcer,
  ServiceDiscovery,
  ServiceInstance,
  createServiceEnvelope,
  defineService,
  resolveMicroserviceCompatibilityProfile,
} from '../../src/microservice/index.js';

function semanticManager() {
  return new MicroserviceManager({
    configuration: {
      profile: 'test',
      compatibilityOverrides: {
        requireContractHash: true,
        requireOperationVersion: true,
        requireAttemptIdentity: true,
        allowUnsignedRemoteEnvelopes: true,
        allowUnsignedEnvelopes: true,
      },
      autoStart: false,
      definitionFiles: [],
      registration: { enabled: false },
      contracts: { freeze: false },
      discovery: { driver: 'memory', required: false },
      idempotency: { driver: 'memory', requiredForCommands: false },
      inbox: { driver: 'memory' },
      workflows: { driver: 'memory' },
      deadLetters: { driver: 'memory' },
      events: { enabled: false },
      http: { enabled: false },
    },
  });
}

test('semantic profile enforcer resolves a named public profile', () => {
  const snapshot = new SemanticProfileEnforcer('enterprise').snapshot();
  assert.equal(snapshot.profile, 'enterprise');
  assert.equal(snapshot.enforced.requireContractHash, true);
  assert.equal(snapshot.enforced.allowUnsignedRemoteEnvelopes, false);
});

test('enterprise profile declarations are reflected by executable semantic policy', () => {
  const profile = resolveMicroserviceCompatibilityProfile('enterprise');
  const enforcer = new SemanticProfileEnforcer(profile);
  const snapshot = enforcer.snapshot().enforced;
  assert.equal(snapshot.strictContracts, true);
  assert.equal(snapshot.requireServiceVersion, true);
  assert.equal(snapshot.requireOperationVersion, true);
  assert.equal(snapshot.requireContractHash, true);
  assert.equal(snapshot.requireAttemptIdentity, true);
  assert.equal(snapshot.requireDeadlines, true);
  assert.equal(snapshot.requireIdempotencyForCommands, true);
  assert.equal(snapshot.allowAutomaticTransportFallback, false);
  assert.equal(snapshot.allowUnsignedLocalEnvelopes, true);
  assert.equal(snapshot.allowUnsignedRemoteEnvelopes, false);
  assert.equal(snapshot.advertiseDegradedInstances, false);
});

test('remote boundary rejects every missing strict envelope field with a stable code', async (t) => {
  const fabric = semanticManager();
  t.after(() => fabric.close());
  const service = defineService('semantic.echo', {
    version: '2.3.0',
    operations: {
      find: { kind: 'query', version: '4.1.0', transports: ['http'] },
    },
  });
  fabric.registerService(service, { find: async (payload) => payload });
  await fabric.start();

  const valid = createServiceEnvelope({
    service: service.name,
    serviceVersion: service.version,
    operation: 'find',
    operationVersion: service.operation('find').version,
    kind: 'query',
    contractHash: service.contractHash,
    payload: { id: 1 },
  });
  const cases = [
    ['deadlineAt', null, 'MICROSERVICE_DEADLINE_REQUIRED'],
    ['serviceVersion', null, 'MICROSERVICE_SERVICE_VERSION_REQUIRED'],
    ['operationVersion', null, 'MICROSERVICE_OPERATION_VERSION_REQUIRED', { version: null }],
    ['contractHash', null, 'MICROSERVICE_CONTRACT_HASH_REQUIRED'],
    ['attemptId', null, 'MICROSERVICE_ATTEMPT_ID_REQUIRED'],
  ];

  for (const [field, value, code, extra = {}] of cases) {
    const malformed = { ...valid, ...extra, [field]: value };
    await assert.rejects(
      () => fabric.dispatcher.dispatch(malformed, { transport: 'http' }),
      (error) => error?.code === code,
      `${field} should fail with ${code}`,
    );
  }

  await assert.rejects(
    () => fabric.dispatcher.dispatch({ ...valid, kind: 'command' }, { transport: 'http' }),
    { code: 'MICROSERVICE_OPERATION_KIND_MISMATCH' },
  );
  await assert.rejects(
    () => fabric.dispatcher.dispatch({ ...valid, contractHash: 'wrong' }, { transport: 'http' }),
    { code: 'MICROSERVICE_CONTRACT_HASH_MISMATCH' },
  );
  await assert.rejects(
    () => fabric.dispatcher.dispatch({ ...valid, serviceVersion: '3.0.0' }, { transport: 'http' }),
    { code: 'MICROSERVICE_SERVICE_VERSION_INCOMPATIBLE' },
  );
  await assert.rejects(
    () => fabric.dispatcher.dispatch({ ...valid, operationVersion: '5.0.0', version: '5.0.0' }, { transport: 'http' }),
    { code: 'MICROSERVICE_OPERATION_VERSION_INCOMPATIBLE' },
  );
});

test('enterprise permits unsigned trusted-local dispatch but rejects unsigned remote dispatch', async (t) => {
  const fabric = new MicroserviceManager({
    configuration: {
      profile: 'enterprise', autoStart: false, definitionFiles: [],
      registration: { enabled: false }, contracts: { freeze: false },
      discovery: { driver: 'memory' }, idempotency: { driver: 'memory' },
      inbox: { driver: 'memory' }, workflows: { driver: 'memory' },
      deadLetters: { driver: 'memory' }, events: { enabled: false }, http: { enabled: false },
    },
  });
  t.after(() => fabric.close());
  const service = defineService('semantic.local', {
    operations: { find: { kind: 'query', transports: ['local'] } },
  });
  fabric.registerService(service, { find: async () => 'ok' });
  await fabric.start();
  const envelope = createServiceEnvelope({
    service: service.name,
    serviceVersion: service.version,
    operation: 'find',
    operationVersion: service.operation('find').version,
    kind: 'query',
    contractHash: service.contractHash,
    payload: null,
  });
  assert.equal(
    await fabric.dispatcher.dispatch(envelope, { transport: 'local', trustedEnvelope: true }),
    'ok',
  );
  await assert.rejects(
    () => fabric.dispatcher.dispatch(envelope, { transport: 'http' }),
    { code: 'MICROSERVICE_SIGNATURE_REQUIRED' },
  );
});

test('fail-closed discovery rejects stale cache after a registry failure', async () => {
  let calls = 0;
  const instance = new ServiceInstance({
    service: 'catalog', instanceId: 'catalog-1', version: '1.0.0',
    contractHash: 'hash', state: 'ready', endpoints: { http: { url: 'http://127.0.0.1' } },
  });
  const registry = {
    async list() {
      calls++;
      if (calls === 1) return [instance];
      throw new Error('registry unavailable');
    },
    health() { return { ok: true, driver: 'fake' }; },
    async close() {},
  };
  const discovery = new ServiceDiscovery(registry, {
    cacheTtlMs: 1,
    staleWhileRevalidateMs: 10_000,
    failClosed: true,
    allowStale: true,
  });
  await discovery.resolve('catalog');
  await new Promise((resolve) => setTimeout(resolve, 3));
  await assert.rejects(
    () => discovery.resolve('catalog'),
    { code: 'MICROSERVICE_DISCOVERY_REFRESH_FAILED' },
  );
  assert.equal(discovery.snapshot().stats.staleRejected, 1);
  await discovery.close();
});
