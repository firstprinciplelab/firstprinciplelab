'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MemoryInbox,
  MicroserviceConfiguration,
  RawMongoInbox,
  RedisInbox,
} from '../../src/microservice/index.js';
import { setTimeout as sleep } from 'node:timers/promises';

test('memory inbox renews repeatable processing leases and reclaims abandoned work', async () => {
  const renewing = new MemoryInbox({ processingTtlMs: 30, renewEveryMs: 10, renewProcessing: true });
  assert.equal(renewing.begin('renewed', { delivery: 'request-ack' }), true);
  await sleep(75);
  assert.equal(renewing.begin('renewed', { delivery: 'request-ack' }), false);
  assert.ok(renewing.snapshot().stats.renewals >= 2);
  assert.equal(renewing.complete('renewed', { ok: true }), true);
  await renewing.close();

  const abandoned = new MemoryInbox({ processingTtlMs: 20, renewProcessing: false });
  assert.equal(abandoned.begin('abandoned', { delivery: 'at-least-once' }), true);
  await sleep(30);
  assert.equal(abandoned.begin('abandoned', { delivery: 'at-least-once' }), true);
  assert.equal(abandoned.snapshot().stats.reclaimed, 1);
  assert.equal(abandoned.complete('abandoned', { recovered: true }), true);
  await abandoned.close();
});

test('at-most-once inbox records are never reclaimed from the processing lease', async () => {
  const inbox = new MemoryInbox({ ttlMs: 1_000, processingTtlMs: 20, renewProcessing: false });
  assert.equal(inbox.begin('once', { delivery: 'at-most-once' }), true);
  await sleep(30);
  assert.equal(inbox.begin('once', { delivery: 'at-most-once' }), false);
  assert.equal(inbox.snapshot().stats.reclaimed, 0);
  await inbox.close();
});

test('Redis inbox uses atomic owner/fence reclamation and rejects a stale owner completion', async () => {
  const redis = new FakeRedis();
  const first = new RedisInbox(redis, { ttlMs: 1_000, processingTtlMs: 20, renewProcessing: false, pollMs: 5 });
  const second = new RedisInbox(redis, { ttlMs: 1_000, processingTtlMs: 20, renewProcessing: false, pollMs: 5 });
  assert.equal(await first.begin('redis-message', { delivery: 'request-ack' }), true);
  await sleep(30);
  assert.equal(await second.begin('redis-message', { delivery: 'request-ack' }), true);
  assert.equal(await first.complete('redis-message', { owner: 'first' }), false);
  assert.equal(await second.complete('redis-message', { owner: 'second' }), true);
  const record = await second.get('redis-message');
  assert.equal(record.state, 'completed');
  assert.deepEqual(record.result, { owner: 'second' });
  assert.equal(second.snapshot().stats.reclaimed, 1);
  await first.close();
  await second.close();
});

test('RawMongo inbox uses owner/fence compare-and-set during recovery', async () => {
  const collection = new FakeMongoCollection();
  const database = { collection: () => collection };
  const first = new RawMongoInbox(database, { ttlMs: 1_000, processingTtlMs: 20, renewProcessing: false, pollMs: 5 });
  const second = new RawMongoInbox(database, { ttlMs: 1_000, processingTtlMs: 20, renewProcessing: false, pollMs: 5 });
  assert.equal(await first.begin('mongo-message', { delivery: 'at-least-once' }), true);
  await sleep(30);
  assert.equal(await second.begin('mongo-message', { delivery: 'at-least-once' }), true);
  assert.equal(await first.fail('mongo-message', new Error('stale owner')), false);
  assert.equal(await second.complete('mongo-message', { recovered: true }), true);
  const record = await second.get('mongo-message');
  assert.equal(record.state, 'completed');
  assert.equal(record.fence, 2);
  assert.deepEqual(record.result, { recovered: true });
  await first.close();
  await second.close();
});

test('configuration rejects an inbox renewal interval that cannot renew before expiry', () => {
  assert.throws(() => new MicroserviceConfiguration({
    profile: 'enterprise',
    inbox: { processingTtlMs: 100, renewEveryMs: 100, renewProcessing: true },
  }), { code: 'MICROSERVICE_INBOX_RENEWAL_INTERVAL_INVALID' });
});

class FakeRedis {
  constructor() { this.values = new Map(); }

  async sendCommand(args) {
    const [command, scriptOrKey, _keyCount, key, ...argv] = args;
    if (command === 'GET') return this.get(scriptOrKey);
    if (command === 'DEL') return this.values.delete(scriptOrKey) ? 1 : 0;
    if (command !== 'EVAL') throw new Error(`Unsupported fake Redis command ${command}`);
    const script = String(scriptOrKey);
    if (script.includes('local status = 1')) return this.begin(key, argv);
    if (script.includes("record.state = 'completed'")) return this.complete(key, argv);
    if (script.includes("record.state = 'failed'")) return this.fail(key, argv);
    if (script.includes('record.leaseExpiresAt = tonumber(ARGV[3])')) return this.renew(key, argv);
    throw new Error('Unknown Redis inbox Lua script.');
  }

  get(key) {
    const value = this.values.get(key);
    if (!value) return null;
    if (value.expiresAt <= Date.now()) { this.values.delete(key); return null; }
    return value.raw;
  }

  begin(key, argv) {
    const [id, nowValue, owner, expiresAtValue, leaseExpiresAtValue, reclaimValue, metadataJson, ttlValue] = argv;
    const now = Number(nowValue);
    const currentRaw = this.get(key);
    let fence = 1;
    let status = 1;
    if (currentRaw) {
      const current = JSON.parse(currentRaw);
      const repeatable = ['at-least-once', 'request-ack'].includes(current.metadata?.delivery);
      const stale = current.state === 'processing' && Number(current.leaseExpiresAt || 0) <= now;
      if (String(reclaimValue) !== '1' || !repeatable || !stale) return [0, Number(current.fence || 0)];
      fence = Number(current.fence || 0) + 1;
      status = 2;
    }
    const record = {
      id: String(id), state: 'processing', owner: String(owner), fence,
      createdAt: now, updatedAt: now, expiresAt: Number(expiresAtValue),
      leaseExpiresAt: Number(leaseExpiresAtValue), metadata: JSON.parse(metadataJson),
    };
    this.values.set(key, { raw: JSON.stringify(record), expiresAt: Date.now() + Number(ttlValue) });
    return [status, fence];
  }

  renew(key, argv) {
    const [owner, nowValue, leaseExpiresAtValue, ttlValue, fenceValue] = argv;
    const raw = this.get(key);
    if (!raw) return 0;
    const record = JSON.parse(raw);
    if (record.state !== 'processing') return 0;
    if (record.owner !== String(owner) || Number(record.fence) !== Number(fenceValue)) return -1;
    record.updatedAt = Number(nowValue);
    record.leaseExpiresAt = Number(leaseExpiresAtValue);
    record.expiresAt = Number(nowValue) + Number(ttlValue);
    this.values.set(key, { raw: JSON.stringify(record), expiresAt: Date.now() + Number(ttlValue) });
    return 1;
  }

  complete(key, argv) {
    const [owner, resultJson, nowValue, ttlValue, fenceValue] = argv;
    const raw = this.get(key);
    if (!raw) return 0;
    const record = JSON.parse(raw);
    if (record.state !== 'processing') return 0;
    if (owner && (record.owner !== String(owner) || Number(record.fence) !== Number(fenceValue))) return -1;
    Object.assign(record, { state: 'completed', result: JSON.parse(resultJson), completedAt: Number(nowValue), updatedAt: Number(nowValue), expiresAt: Number(nowValue) + Number(ttlValue), leaseExpiresAt: 0, owner: '' });
    this.values.set(key, { raw: JSON.stringify(record), expiresAt: Date.now() + Number(ttlValue) });
    return 1;
  }

  fail(key, argv) {
    const [owner, retain, errorJson, nowValue, ttlValue, fenceValue] = argv;
    const raw = this.get(key);
    if (!raw) return 0;
    const record = JSON.parse(raw);
    if (record.state !== 'processing') return 0;
    if (owner && (record.owner !== String(owner) || Number(record.fence) !== Number(fenceValue))) return -1;
    if (String(retain) !== '1') { this.values.delete(key); return 1; }
    Object.assign(record, { state: 'failed', error: JSON.parse(errorJson), failedAt: Number(nowValue), updatedAt: Number(nowValue), expiresAt: Number(nowValue) + Number(ttlValue), leaseExpiresAt: 0, owner: '' });
    this.values.set(key, { raw: JSON.stringify(record), expiresAt: Date.now() + Number(ttlValue) });
    return 1;
  }
}

class FakeMongoCollection {
  constructor() { this.document = null; }
  async insertOne(value) {
    if (this.document?.message_id === value.message_id) throw Object.assign(new Error('duplicate key'), { code: 11000 });
    this.document = structuredClone(value);
    return { insertedId: value.message_id };
  }
  async findOne(filter) { return this.document && matches(this.document, filter) ? structuredClone(this.document) : null; }
  async updateOne(filter, update) {
    if (!this.document || !matches(this.document, filter)) return { matchedCount: 0, modifiedCount: 0 };
    this.document = { ...this.document, ...(update.$set || {}) };
    for (const [key, amount] of Object.entries(update.$inc || {})) this.document[key] = Number(this.document[key] || 0) + Number(amount);
    return { matchedCount: 1, modifiedCount: 1 };
  }
  async deleteOne(filter) {
    if (!this.document || !matches(this.document, filter)) return { deletedCount: 0 };
    this.document = null;
    return { deletedCount: 1 };
  }
}

function matches(document, filter) {
  return Object.entries(filter || {}).every(([key, expected]) => {
    const actual = key.split('.').reduce((value, part) => value?.[part], document);
    if (expected && typeof expected === 'object' && !Array.isArray(expected) && !(expected instanceof Date)) {
      if ('$lte' in expected) return Number(actual) <= Number(expected.$lte);
      if ('$in' in expected) return expected.$in.includes(actual);
    }
    return actual === expected;
  });
}
