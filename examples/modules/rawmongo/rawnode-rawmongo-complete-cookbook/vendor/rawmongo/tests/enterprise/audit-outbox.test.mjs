'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RAWMONGO_AUDIT_GENESIS_HASH,
  RawMongoAuditChain,
  RawMongoAuditLedger,
  RawMongoAuditVerificationError,
} from '../../orm/audit-chain.js';
import { OutboxDispatcher } from '../../orm/unit-of-work.js';

class MemoryStateCollection {
  constructor() { this.document = null; }
  async findOne(filter) {
    return this.document && this.document._id === filter._id ? structuredClone(this.document) : null;
  }
  async updateOne(filter, update, options = {}) {
    if (!this.document) {
      if (!options.upsert) return { matchedCount: 0, modifiedCount: 0 };
      this.document = { ...(update.$setOnInsert || {}), ...(update.$set || {}) };
      return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1, upsertedId: this.document._id };
    }
    const matches = this.document._id === filter._id
      && (filter.version === undefined || this.document.version === filter.version)
      && (filter.sequence === undefined || this.document.sequence === filter.sequence)
      && (filter.last_hash === undefined || this.document.last_hash === filter.last_hash);
    if (!matches) return { matchedCount: 0, modifiedCount: 0 };
    Object.assign(this.document, update.$set || {});
    return { matchedCount: 1, modifiedCount: 1 };
  }
}

class MemoryAuditCollection {
  constructor() { this.documents = []; }
  async insertOne(record) { this.documents.push(structuredClone(record)); return { insertedId: record._id }; }
  async insertMany(records) { this.documents.push(...structuredClone(records)); return { insertedCount: records.length }; }
  find(filter) {
    const rows = this.documents
      .filter((record) => record.integrity.stream === filter['integrity.stream'])
      .sort((left, right) => left.integrity.sequence - right.integrity.sequence);
    return { async toArray() { return structuredClone(rows); } };
  }
}

test('purpose-separated audit chain detects record mutation and continuity breaks', () => {
  const chain = new RawMongoAuditChain({ secret: Buffer.alloc(32, 7), keyId: 'audit-2026-08', stream: 'payments' });
  const records = chain.sealBatch([
    { _id: 'one', action: 'created', amount: 1200 },
    { _id: 'two', action: 'updated', amount: 1300 },
  ], { previousHash: RAWMONGO_AUDIT_GENESIS_HASH, sequence: 1 });

  assert.equal(chain.verifyChain(records), true);
  const tampered = structuredClone(records);
  tampered[1].amount = 999999;
  assert.throws(() => chain.verifyChain(tampered), RawMongoAuditVerificationError);
  assert.equal(chain.snapshot().keyId, 'audit-2026-08');
  assert.equal('secret' in chain.snapshot(), false);
  chain.close();
});

test('transactional audit ledger serializes stream heads and verifies the durable chain', async () => {
  const stateCollection = new MemoryStateCollection();
  const auditCollection = new MemoryAuditCollection();
  const db = { collection(name) { return name === 'rawmongo_audit_heads' ? stateCollection : auditCollection; } };
  const ledger = new RawMongoAuditLedger(db, {
    chain: { secret: Buffer.alloc(32, 13), keyId: 'audit-primary', stream: 'application' },
  });
  const session = { inTransaction: true };

  const first = await ledger.append([{ _id: 'a', action: 'created' }, { _id: 'b', action: 'updated' }], { session });
  const second = await ledger.append({ _id: 'c', action: 'deleted' }, { session });

  assert.deepEqual(first.map((record) => record.integrity.sequence), [1, 2]);
  assert.equal(second[0].integrity.sequence, 3);
  assert.equal(second[0].integrity.previous_hash, first[1].integrity.hash);
  assert.equal(stateCollection.document.sequence, 3);
  assert.equal(auditCollection.documents.length, 3);
  assert.deepEqual(await ledger.verify(), {
    ok: true,
    records: 3,
    stream: 'application',
    firstSequence: 1,
    lastSequence: 3,
  });
});

test('transactional audit ledger rejects non-transactional append by default', async () => {
  const db = { collection: () => ({ findOne: async () => null }) };
  const ledger = new RawMongoAuditLedger(db, { chain: { secret: Buffer.alloc(32, 5) } });
  await assert.rejects(
    ledger.append({ _id: 'unsafe' }),
    (error) => error.code === 'RAWMONGO_AUDIT_TRANSACTION_REQUIRED',
  );
});

test('outbox dispatcher enforces maxItems before concurrent workers claim work', async () => {
  const dispatcher = new OutboxDispatcher({}, async () => {}, { maxConcurrency: 16 });
  let claims = 0;
  dispatcher.workOne = async () => {
    claims++;
    await new Promise((resolve) => setImmediate(resolve));
    return { ok: true, id: claims };
  };

  const report = await dispatcher.run({ maxItems: 3, concurrency: 16 });
  assert.equal(claims, 3);
  assert.equal(report.processed, 3);
  assert.equal(report.results.length, 3);
});
