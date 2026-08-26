'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MemoryAuditSink,
  SecurityAudit,
  SecurityConcurrencyGate,
  SecurityContextFactory,
  SecurityPolicyRegistry,
  registerBuiltInPolicies,
} from '../../src/security/index.js';

class FailingAuditSink {
  constructor() { this.name = 'failing'; this.calls = 0; }
  async writeBatch() { this.calls++; throw new Error('sink unavailable'); }
}

test('tenant and identity headers are untrusted by default', async () => {
  const factory = new SecurityContextFactory({ fingerprintKey: 'context-hardening-key-context-hardening-key' });
  const context = await factory.from({
    headers: { 'x-tenant-id': 'spoofed-tenant' },
    actor: { id: 'u1', name: 'Visible Name', email: 'private@example.test' },
  });
  assert.equal(context.tenant, null);
  assert.equal(context.actor.id, 'u1');
  assert.equal(context.actor.name, undefined);

  const trusted = new SecurityContextFactory({
    trustTenantHeaders: true,
    includeIdentityNames: true,
    fingerprintKey: 'context-hardening-key-context-hardening-key',
  });
  const trustedContext = await trusted.from({
    headers: { 'x-tenant-id': 'trusted-by-deployment' },
    actor: { id: 'u1', name: 'Visible Name', email: 'private@example.test' },
  });
  assert.equal(trustedContext.tenant.id, 'trusted-by-deployment');
  assert.equal(trustedContext.actor.name, 'Visible Name');
  assert.equal(JSON.stringify(trustedContext.toJSON()).includes('private@example.test'), false);
});

test('tenant-boundary policy denies unresolved tenant identity', async () => {
  const registry = new SecurityPolicyRegistry();
  registerBuiltInPolicies(registry);
  const policy = registry.get('tenant-boundary');
  const decision = await policy.evaluate('document.update', { tenant: null, resource: { tenantId: 't1' } }, { options: {} });
  assert.equal(decision.denied, true);
  assert.equal(decision.code, 'SECURITY_TENANT_BOUNDARY_UNRESOLVED');
});

test('concurrency gate honors zero queued work and already-aborted signals', async () => {
  const gate = new SecurityConcurrencyGate({ defaultLimit: 1, maxQueuedPerKey: 0 });
  const lease = await gate.acquire('critical');
  await assert.rejects(
    gate.acquire('critical'),
    (error) => error?.code === 'SECURITY_CONCURRENCY_QUEUE_FULL',
  );
  const controller = new AbortController();
  controller.abort(new Error('cancelled-before-acquire'));
  await assert.rejects(gate.acquire('other', { signal: controller.signal }), /cancelled-before-acquire/);
  lease.release();
  await gate.close();
});

test('required audit failure restores chain state and requeues the exact batch', async () => {
  const failing = new FailingAuditSink();
  const audit = new SecurityAudit({
    sinks: [failing],
    required: true,
    failClosed: true,
    batchSize: 1,
    flushIntervalMs: 0,
    chain: { key: 'audit-hardening-key'.repeat(3), stream: 'hardening' },
  });
  await audit.record({ name: 'security.required.audit', severity: 'high' });
  await assert.rejects(
    audit.flush(),
    (error) => error?.code === 'SECURITY_AUDIT_SINK_FAILED',
  );
  assert.equal(audit.snapshot().queueItems, 1);
  assert.equal(audit.snapshot().chain.sequence, 0);

  const memory = new MemoryAuditSink();
  audit.removeSink(failing);
  audit.addSink(memory);
  const result = await audit.flush();
  assert.equal(result.persisted, 1);
  assert.equal(memory.all()[0].chain.sequence, 1);
  await audit.close();
});

test('audit close drains every queued batch before closing sinks', async () => {
  const memory = new MemoryAuditSink();
  const audit = new SecurityAudit({
    sinks: [memory],
    batchSize: 2,
    flushIntervalMs: 0,
    chain: { enabled: false },
  });
  for (let index = 0; index < 7; index++) await audit.record({ name: `security.close.${index}` });
  await audit.close();
  assert.equal(memory.all().length, 7);
  assert.equal(audit.snapshot().queueItems, 0);
  assert.equal(audit.snapshot().stats.persisted, 7);
});
