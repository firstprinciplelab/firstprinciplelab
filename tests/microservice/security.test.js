'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServiceEnvelope, EnvelopeSigner, ServiceTrustStore } from '../../src/microservice/index.js';

test('signed envelopes verify and replay is rejected', () => {
  const key = Buffer.alloc(32, 7);
  const trust = new ServiceTrustStore({ primary: { secret: key } });
  const signer = new EnvelopeSigner({ keyId: 'primary', key, trust, requireSignatures: true });
  const envelope = signer.sign(createServiceEnvelope({ service: 'orders', operation: 'find', kind: 'query', payload: { id: 1 } }));
  assert.equal(signer.verify(envelope), true);
  assert.throws(() => signer.verify(envelope), { code: 'MICROSERVICE_REPLAY_DETECTED' });
});

test('production configuration rejects signing keys shorter than 32 bytes', async () => {
  const { MicroserviceConfiguration } = await import('../../src/microservice/index.js');
  assert.throws(() => new MicroserviceConfiguration({
    profile: 'production',
    security: { enabled: true, requireSignatures: true, key: 'too-short' },
    discovery: { driver: 'redis' },
    idempotency: { driver: 'redis' },
    inbox: { driver: 'redis' },
    workflows: { driver: 'redis' },
    deadLetters: { driver: 'redis' },
  }), { code: 'MICROSERVICE_SIGNING_KEY_WEAK' });
});

test('signer accepts byte-oriented keys without string coercion', () => {
  const key = new Uint8Array(32).fill(11);
  const signer = new EnvelopeSigner({ keyId: 'bytes', key, minimumKeyBytes: 32, requireSignatures: true });
  const envelope = signer.sign(createServiceEnvelope({ service: 'orders', operation: 'find', kind: 'query', payload: { id: 2 } }));
  assert.equal(signer.verify(envelope), true);
});

test('production configuration measures byte-oriented signing keys by their actual length', async () => {
  const { MicroserviceConfiguration } = await import('../../src/microservice/index.js');
  const base = {
    profile: 'production',
    discovery: { driver: 'redis' },
    idempotency: { driver: 'redis' },
    inbox: { driver: 'redis' },
    workflows: { driver: 'redis' },
    deadLetters: { driver: 'redis' },
  };
  const valid = new MicroserviceConfiguration({
    ...base,
    security: { enabled: true, requireSignatures: true, key: new Uint8Array(32).fill(13) },
  });
  assert.equal(valid.get('security.key').byteLength, 32);
  assert.throws(() => new MicroserviceConfiguration({
    ...base,
    security: { enabled: true, requireSignatures: true, key: new Uint8Array(31).fill(13) },
  }), { code: 'MICROSERVICE_SIGNING_KEY_WEAK' });
});

test('signature freshness metadata is authenticated and cannot be rewritten', () => {
  const key = Buffer.alloc(32, 17);
  const signer = new EnvelopeSigner({ keyId: 'protected', key, requireSignatures: true });
  const envelope = signer.sign(createServiceEnvelope({
    service: 'orders', operation: 'find', kind: 'query', payload: { id: 3 },
  }), { signedAt: Date.now() - 1_000 });
  const tampered = {
    ...envelope,
    signature: { ...envelope.signature, signedAt: Date.now() },
  };
  assert.throws(() => signer.verify(tampered), { code: 'MICROSERVICE_SIGNATURE_INVALID' });
});

test('signed durable duplicate delivery is authenticated then suppressed by the inbox', async (t) => {
  const key = Buffer.alloc(32, 19);
  const fabric = new (await import('../../src/microservice/index.js')).MicroserviceManager({
    configuration: {
      profile: 'test',
      autoStart: false,
      definitionFiles: [],
      contracts: { freeze: false },
      security: { enabled: true, requireSignatures: true, keyId: 'inbox', key },
      discovery: { driver: 'memory', required: false },
      idempotency: { driver: 'memory', requiredForCommands: false },
      inbox: { driver: 'memory' },
      workflows: { driver: 'memory' },
      deadLetters: { driver: 'memory' },
      http: { enabled: false },
      events: { enabled: false },
    },
  });
  t.after(() => fabric.close());
  let executions = 0;
  const definition = (await import('../../src/microservice/index.js')).defineService('secure.echo', {
    version: '1.0.0',
    operations: { reflect: { kind: 'query', transports: ['local'] } },
  });
  fabric.registerService(definition, { reflect: async (payload) => { executions++; return payload; } });
  await fabric.start();
  const envelope = fabric.signer.sign(createServiceEnvelope({
    id: 'signed-durable-message',
    service: 'secure.echo',
    operation: 'reflect',
    kind: 'query',
    contractHash: definition.contractHash,
    payload: { value: 7 },
  }));
  const first = await fabric.dispatcher.dispatch(envelope, { transport: 'local', trustedEnvelope: true });
  const second = await fabric.dispatcher.dispatch(envelope, { transport: 'local', trustedEnvelope: true });
  assert.deepEqual(first, { value: 7 });
  assert.deepEqual(second, { value: 7 });
  assert.equal(executions, 1);
});



test('signer preserves an explicit zero clock-skew policy', () => {
  const key = Buffer.alloc(32, 23);
  const signer = new EnvelopeSigner({
    keyId: 'zero-skew',
    key,
    clockSkewMs: 0,
    requireSignatures: true,
  });
  assert.equal(signer.clockSkewMs, 0);
});
