'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DeploymentAttestor,
  MemoryIncidentStore,
  SecurityClusterBridge,
  SecurityIncidentCoordinator,
} from '../../src/security/index.js';

test('fail-open cluster bridge reports degraded state instead of false publication success', async () => {
  const bridge = new SecurityClusterBridge({
    enabled: true,
    signed: true,
    key: 'cluster-hardening-key-cluster-hardening-key',
    failClosed: false,
  });
  await bridge.start();
  assert.equal(bridge.snapshot().state, 'degraded');
  const result = await bridge.publish('incident.updated', { id: 'i1' });
  assert.equal(result.published, false);
  assert.equal(result.degraded, true);
  await bridge.close();
});

test('cluster envelopes enforce signatures, event names, freshness, and replay protection', async () => {
  const key = 'cluster-envelope-key-cluster-envelope-key';
  const sender = new SecurityClusterBridge({ enabled: true, signed: true, key, nodeId: 'sender' });
  const receiver = new SecurityClusterBridge({ enabled: true, signed: true, key, nodeId: 'receiver' });
  const received = [];
  receiver.on('incident.updated', (payload) => received.push(payload));
  const envelope = sender.envelope('incident.updated', { id: 'i1', version: 2 });
  assert.equal(await receiver.receive(JSON.stringify(envelope)), true);
  assert.equal(await receiver.receive(JSON.stringify(envelope)), false);
  assert.equal(received.length, 1);
  assert.equal(receiver.snapshot().stats.replays, 1);
  assert.throws(() => sender.envelope('error', {}), (error) => error?.code === 'SECURITY_CLUSTER_TYPE_INVALID');
  await sender.close();
  await receiver.close();
});

test('deployment attestations enforce issuer, environment, time, and bounded lifetime', () => {
  const key = 'attestation-hardening-key-attestation-hardening-key';
  const attestor = new DeploymentAttestor({
    key,
    issuer: 'rawnode-app',
    environment: 'production',
    ttlMs: 60_000,
    maxTtlMs: 120_000,
    clockSkewMs: 1_000,
  });
  const now = 1_800_000_000_000;
  const signed = attestor.sign({ build: 'abc' }, { now });
  assert.equal(attestor.verify(signed, { now: now + 1_000 }).ok, true);
  assert.equal(attestor.verify(signed, { now: now + 1_000, issuer: 'other' }).code, 'SECURITY_ATTESTATION_ISSUER_MISMATCH');
  assert.equal(attestor.verify(signed, { now: now + 61_000 }).code, 'SECURITY_ATTESTATION_EXPIRED');

  const future = attestor.sign({ build: 'future' }, { now: now + 10_000 });
  assert.equal(attestor.verify(future, { now }).code, 'SECURITY_ATTESTATION_ISSUED_IN_FUTURE');
});

test('remote incident updates never overwrite newer local versions', async () => {
  const coordinator = new SecurityIncidentCoordinator({ store: new MemoryIncidentStore() });
  const created = await coordinator.create({ id: 'incident-1', title: 'Remote ordering' }, { publish: false });
  const acknowledged = await coordinator.acknowledge(created.id, { publish: false });
  const stale = await coordinator.applyRemote('incident.updated', created.toJSON());
  assert.equal(stale.applied, false);
  assert.equal(stale.stale, true);
  assert.equal((await coordinator.get(created.id)).version, acknowledged.version);
  await coordinator.close();
});
