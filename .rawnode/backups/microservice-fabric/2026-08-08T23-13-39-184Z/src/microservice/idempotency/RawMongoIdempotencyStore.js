'use strict';

import { IdempotencyConflictError } from '../errors/MicroserviceError.js';
import { randomId, sha256, sleep, stableStringify } from '../support/safe.js';

/**
 * Distributed idempotency store backed by RawMongo.
 *
 * Acquisition is guarded by the collection's unique `key` index. A bounded
 * lease makes abandoned pending records recoverable without allowing two
 * owners to complete the same operation concurrently.
 */
export class RawMongoIdempotencyStore {
  constructor(database, options = {}) {
    if (!database) throw new TypeError('RawMongoIdempotencyStore requires a database.');
    this.database = database;
    this.collectionName = options.collection || 'microservice_idempotency';
    this.collection = resolveCollection(database, this.collectionName);
    this.ttlMs = Math.max(1, Number(options.ttlMs) || 86_400_000);
    this.pendingTtlMs = Math.max(1, Number(options.pendingTtlMs) || 60_000);
    this.pollMs = Math.max(5, Number(options.pollMs) || 25);
    this.owner = randomId('idem');
    this.stats = {
      acquired: 0,
      recovered: 0,
      hits: 0,
      conflicts: 0,
      waits: 0,
      completed: 0,
      failed: 0,
    };
  }

  fingerprint(payload) {
    return sha256(stableStringify(payload));
  }

  async run(key, payload, work, options = {}) {
    const id = String(key || '');
    if (!id) return await work();
    const fingerprint = options.fingerprint || this.fingerprint(payload);
    const owner = `${this.owner}:${randomId('op')}`;
    const now = Date.now();
    const pending = {
      key: id,
      state: 'pending',
      owner,
      request_hash: fingerprint,
      created_at: new Date(now),
      updated_at: new Date(now),
      lease_expires_at: new Date(now + Number(options.pendingTtlMs || this.pendingTtlMs)),
      expires_at: new Date(now + Number(options.pendingTtlMs || this.pendingTtlMs)),
      service: options.service || serviceFromKey(id),
      operation: options.operation || operationFromKey(id),
    };

    try {
      await this.collection.insertOne(pending);
      this.stats.acquired++;
      return await this.executeOwned(id, owner, fingerprint, work, options);
    } catch (error) {
      if (!duplicateKey(error)) throw error;
      return await this.wait(id, fingerprint, payload, work, options);
    }
  }

  async executeOwned(key, owner, fingerprint, work, options = {}) {
    try {
      const value = await work();
      const now = Date.now();
      const result = await this.collection.updateOne(
        { key, owner, state: 'pending', request_hash: fingerprint },
        {
          $set: {
            state: 'completed',
            result: value,
            completed_at: new Date(now),
            updated_at: new Date(now),
            expires_at: new Date(now + Number(options.ttlMs || this.ttlMs)),
          },
          $unset: { lease_expires_at: '' },
        },
      );
      if (matchedCount(result) !== 1) {
        const error = new Error('Idempotency lease was lost before completion.');
        error.code = 'MICROSERVICE_IDEMPOTENCY_LEASE_LOST';
        error.retryable = true;
        throw error;
      }
      this.stats.completed++;
      return value;
    } catch (error) {
      this.stats.failed++;
      try { await this.collection.deleteOne({ key, owner, state: 'pending' }); } catch {}
      throw error;
    }
  }

  async wait(key, fingerprint, payload, work, options = {}) {
    const deadlineAt = Number(options.deadlineAt || Date.now() + this.pendingTtlMs);
    this.stats.waits++;

    while (Date.now() < deadlineAt) {
      const record = await this.collection.findOne({ key });
      if (!record) return await this.run(key, payload, work, { ...options, fingerprint });
      if (record.request_hash !== fingerprint) {
        this.stats.conflicts++;
        throw new IdempotencyConflictError();
      }
      if (record.state === 'completed') {
        this.stats.hits++;
        return record.result;
      }

      const lease = dateValue(record.lease_expires_at);
      if (record.state === 'pending' && lease > 0 && lease <= Date.now()) {
        const owner = `${this.owner}:${randomId('recovery')}`;
        const now = Date.now();
        const claimed = await this.collection.findOneAndUpdate(
          {
            key,
            state: 'pending',
            request_hash: fingerprint,
            lease_expires_at: { $lte: new Date(now) },
          },
          {
            $set: {
              owner,
              updated_at: new Date(now),
              lease_expires_at: new Date(now + Number(options.pendingTtlMs || this.pendingTtlMs)),
              expires_at: new Date(now + Number(options.pendingTtlMs || this.pendingTtlMs)),
            },
          },
          { returnDocument: 'after' },
        );
        const value = claimed?.value ?? claimed;
        if (value?.owner === owner) {
          this.stats.recovered++;
          return await this.executeOwned(key, owner, fingerprint, work, options);
        }
      }

      await sleep(this.pollMs, { signal: options.signal, ref: options.ref !== false });
    }

    const error = new Error('Timed out waiting for idempotent operation completion.');
    error.code = 'MICROSERVICE_IDEMPOTENCY_WAIT_TIMEOUT';
    error.retryable = true;
    throw error;
  }

  async get(key) {
    return await this.collection.findOne({ key: String(key) });
  }

  async delete(key) {
    const result = await this.collection.deleteOne({ key: String(key) });
    return deletedCount(result) > 0;
  }

  snapshot() {
    return {
      driver: 'rawmongo',
      collection: this.collectionName,
      ttlMs: this.ttlMs,
      pendingTtlMs: this.pendingTtlMs,
      stats: { ...this.stats },
    };
  }

  async close() {}
}

function resolveCollection(database, name) {
  if (typeof database.collection === 'function') return database.collection(name);
  if (typeof database.db === 'function') return database.db().collection(name);
  if (database[name]) return database[name];
  throw new TypeError(`RawMongo database cannot resolve collection '${name}'.`);
}
function duplicateKey(error) { return error?.code === 11000 || /duplicate\s+key/i.test(error?.message || ''); }
function matchedCount(result) {
  if (result?.matchedCount != null) return Number(result.matchedCount);
  if (result?.result?.n != null) return Number(result.result.n);
  return result?.value ? 1 : 0;
}
function deletedCount(result) { return Number(result?.deletedCount ?? result?.result?.n ?? 0); }
function dateValue(value) { return value instanceof Date ? value.getTime() : Number(new Date(value || 0)); }
function serviceFromKey(key) { return String(key).split(':', 1)[0] || null; }
function operationFromKey(key) { return String(key).split(':', 2)[1] || null; }

export default RawMongoIdempotencyStore;
