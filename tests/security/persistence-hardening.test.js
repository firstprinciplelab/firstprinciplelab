'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { RawMongoQuarantineStore } from '../../src/security/quarantine/RawMongoQuarantineStore.js';
import { RawMongoAuditSink } from '../../src/security/audit/sinks/RawMongoAuditSink.js';
import { MemoryAdmissionStore } from '../../src/security/admission/MemoryAdmissionStore.js';
import { MemoryQuarantineStore } from '../../src/security/quarantine/MemoryQuarantineStore.js';
import { MemoryIncidentStore } from '../../src/security/incidents/MemoryIncidentStore.js';
import { SecurityIncident } from '../../src/security/contracts/SecurityIncident.js';

class FakeCollection {
  constructor() { this.rows = new Map(); this.audit = new Map(); }
  key(filter) { return `${filter.tenant_id ?? '*'}:${filter.type}:${filter.fingerprint}`; }
  async updateOne(filter, update, options = {}) {
    if ('id' in filter && !('type' in filter)) {
      const exists = this.audit.has(filter.id);
      if (!exists && options.upsert) this.audit.set(filter.id, structuredClone(update.$setOnInsert || update.$set));
      return { matchedCount: exists ? 1 : 0, modifiedCount: exists ? 0 : 0, upsertedCount: !exists && options.upsert ? 1 : 0 };
    }
    const key = this.key(filter);
    const exists = this.rows.has(key);
    if (!exists && !options.upsert) return { matchedCount: 0, modifiedCount: 0 };
    const current = this.rows.get(key) || {};
    const next = { ...current, ...(update.$set || {}), ...(update.$setOnInsert || {}) };
    for (const field of Object.keys(update.$unset || {})) delete next[field];
    this.rows.set(key, next);
    return { matchedCount: exists ? 1 : 0, modifiedCount: 1, upsertedCount: !exists ? 1 : 0 };
  }
  async findOne(filter) {
    if ('id' in filter && !('type' in filter)) return this.audit.get(filter.id) || null;
    const row = this.rows.get(this.key(filter));
    if (!row) return null;
    if (filter.released_at === null && row.released_at) return null;
    if (filter.$or && row.expires_at && row.expires_at <= new Date()) return null;
    return structuredClone(row);
  }
  find(filter) {
    let rows = [...this.rows.values()].filter((row) => {
      if (filter.tenant_id && row.tenant_id !== filter.tenant_id) return false;
      if (filter.type && row.type !== filter.type) return false;
      if (filter.released_at === null && row.released_at) return false;
      if (filter.$or && row.expires_at && row.expires_at <= new Date()) return false;
      return true;
    });
    return {
      sort() { rows.sort((a, b) => b.created_at - a.created_at); return this; },
      limit(value) { rows = rows.slice(0, value); return this; },
      async toArray() { return structuredClone(rows); },
    };
  }
  async bulkWrite(operations) {
    let upsertedCount = 0; let matchedCount = 0;
    for (const operation of operations) {
      const { filter, update } = operation.updateOne;
      if (this.audit.has(filter.id)) matchedCount++;
      else { this.audit.set(filter.id, structuredClone(update.$setOnInsert)); upsertedCount++; }
    }
    return { upsertedCount, matchedCount };
  }
}

function database(collection) { return { collection() { return collection; } }; }

test('RawMongo quarantine is idempotent, TTL-aware, list-bounded, and softly releasable', async () => {
  const collection = new FakeCollection();
  const store = new RawMongoQuarantineStore(database(collection), { maxListLimit: 2 });
  const record = {
    id: 'q-1', type: 'subject', fingerprint: 'a'.repeat(64), tenantId: 'tenant-1', severity: 'critical',
    reason: 'test', incidentId: 'incident-1', source: 'test', metadata: { safe: true },
    createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60_000).toISOString(),
  };
  await store.put(record);
  await store.put({ ...record, reason: 'updated' });
  assert.equal((await store.get('subject', record.fingerprint, 'tenant-1')).reason, 'updated');
  assert.equal((await store.list({ tenantId: 'tenant-1', limit: 100 })).length, 1);
  assert.equal(await store.delete('subject', record.fingerprint, 'tenant-1', { reason: 'released' }), true);
  assert.equal(await store.get('subject', record.fingerprint, 'tenant-1'), null);
  assert.equal((await store.list({ includeReleased: true })).length, 1);
  assert.equal((await store.health()).distributed, true);
});

test('RawMongo audit retries are idempotent by immutable event id', async () => {
  const collection = new FakeCollection();
  const sink = new RawMongoAuditSink(database(collection));
  const entries = [{ event: { id: 'event-1', name: 'security.test', category: 'test', action: 'write', outcome: 'success', severity: 'info' }, chain: { sequence: 1, previousHash: '0'.repeat(64), hash: 'a'.repeat(64), stream: 'application' } }];
  await sink.writeBatch(entries);
  await sink.writeBatch(entries);
  assert.equal(collection.audit.size, 1);
  assert.equal(sink.snapshot().stats.replays, 1);
});

test('bounded memory stores never silently evict active constrained state', async () => {
  const admission = new MemoryAdmissionStore({ maxEntries: 1, pruneIntervalMs: 60_000 });
  await admission.consume('a', { capacity: 1, refillPerSecond: 0, cost: 1, ttlMs: 60_000 });
  const denied = await admission.consume('b', { capacity: 1, refillPerSecond: 0, cost: 1, ttlMs: 60_000 });
  assert.equal(denied.allowed, false);
  assert.equal(denied.reason, 'store-capacity');
  assert.equal(admission.entries.has('a'), true);

  const quarantine = new MemoryQuarantineStore({ maxItems: 1 });
  await quarantine.put({ id: 'q1', type: 'ip', fingerprint: '1'.repeat(64), expiresAt: new Date(Date.now() + 60_000).toISOString() });
  await assert.rejects(() => quarantine.put({ id: 'q2', type: 'ip', fingerprint: '2'.repeat(64), expiresAt: new Date(Date.now() + 60_000).toISOString() }), (error) => error?.code === 'SECURITY_QUARANTINE_CAPACITY_EXCEEDED');

  const incidents = new MemoryIncidentStore({ maxItems: 1 });
  await incidents.put(new SecurityIncident({ id: 'i1', title: 'active' }));
  await assert.rejects(() => incidents.put(new SecurityIncident({ id: 'i2', title: 'also active' })), (error) => error?.code === 'SECURITY_INCIDENT_CAPACITY_EXCEEDED');
  assert.ok(await incidents.get('i1'));
});
