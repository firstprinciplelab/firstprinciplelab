'use strict';

import { IdempotencyConflictError } from '../errors/MicroserviceError.js';
import { randomId, sha256, sleep, stableStringify } from '../support/safe.js';

/**
 * Distributed idempotency store backed by RawMongo.
 *
 * A unique key elects one owner. Pending ownership is a renewable lease and
 * every recovery increments a fencing token. Completion and renewal both use
 * compare-and-set filters so an expired owner cannot publish a result after a
 * newer owner has taken over.
 */
export class RawMongoIdempotencyStore {
  constructor(database, options = {}) {
    if (!database) throw new TypeError('RawMongoIdempotencyStore requires a database.');
    this.database = database;
    this.collectionName = options.collection || 'microservice_idempotency';
    this.collection = resolveCollection(database, this.collectionName);
    this.ttlMs = Math.max(1, Number(options.ttlMs) || 86_400_000);
    this.pendingTtlMs = Math.max(1, Number(options.pendingTtlMs) || 60_000);
    this.renewPending = options.renewPending !== false;
    this.renewEveryMs = Math.max(
      10,
      Number(options.renewEveryMs) || Math.floor(this.pendingTtlMs / 3),
    );
    this.pollMs = Math.max(5, Number(options.pollMs) || 25);
    this.owner = randomId('idem');
    this.leases = new Set();
    this.closed = false;
    this.stats = {
      acquired: 0,
      recovered: 0,
      hits: 0,
      conflicts: 0,
      waits: 0,
      completed: 0,
      failed: 0,
      renewals: 0,
      leaseLosses: 0,
    };
  }

  fingerprint(payload) { return sha256(stableStringify(payload)); }

  async run(key, payload, work, options = {}) {
    if (this.closed) throw closedError();
    const id = String(key || '');
    if (!id) return await work({ signal: options.signal || null, fencingToken: null });

    const fingerprint = options.fingerprint || this.fingerprint(payload);
    const owner = `${this.owner}:${randomId('op')}`;
    const now = Date.now();
    const pendingTtlMs = Number(options.pendingTtlMs || this.pendingTtlMs);
    const pending = {
      key: id,
      state: 'pending',
      owner,
      fence: 1,
      request_hash: fingerprint,
      created_at: new Date(now),
      updated_at: new Date(now),
      lease_expires_at: new Date(now + pendingTtlMs),
      expires_at: new Date(now + pendingTtlMs),
      service: options.service || serviceFromKey(id),
      operation: options.operation || operationFromKey(id),
    };

    try {
      await this.collection.insertOne(pending);
      this.stats.acquired++;
      return await this.executeOwned(id, owner, 1, fingerprint, work, options);
    } catch (error) {
      if (!duplicateKey(error)) throw error;
      return await this.wait(id, fingerprint, payload, work, options);
    }
  }

  async executeOwned(key, owner, fence, fingerprint, work, options = {}) {
    const lease = this.startLease(key, owner, fence, fingerprint, options);
    try {
      const value = await work({
        signal: lease.signal,
        owner,
        fencingToken: fence,
      });
      lease.assertOwned();
      const now = Date.now();
      const result = await this.collection.updateOne(
        { key, owner, fence, state: 'pending', request_hash: fingerprint },
        {
          $set: {
            state: 'completed',
            result: value,
            completed_at: new Date(now),
            updated_at: new Date(now),
            expires_at: new Date(now + Number(options.ttlMs || this.ttlMs)),
          },
          $unset: { lease_expires_at: '', owner: '' },
        },
      );
      if (matchedCount(result) !== 1) throw leaseLost();
      this.stats.completed++;
      return value;
    } catch (error) {
      this.stats.failed++;
      try {
        await this.collection.deleteOne({ key, owner, fence, state: 'pending' });
      } catch {}
      throw error;
    } finally {
      lease.close();
    }
  }

  startLease(key, owner, fence, fingerprint, options = {}) {
    const parentSignal = options.signal || null;
    const controller = new AbortController();
    const pendingTtlMs = Number(options.pendingTtlMs || this.pendingTtlMs);
    let lost = null;
    let timer = null;

    const abortFromParent = () => controller.abort(parentSignal.reason);
    if (parentSignal?.aborted) controller.abort(parentSignal.reason);
    else parentSignal?.addEventListener?.('abort', abortFromParent, { once: true });

    const state = {
      signal: controller.signal,
      assertOwned: () => {
        if (lost) throw lost;
        if (controller.signal.aborted) throw controller.signal.reason || leaseLost();
      },
      close: () => {
        if (timer) clearTimeout(timer);
        timer = null;
        parentSignal?.removeEventListener?.('abort', abortFromParent);
        this.leases.delete(state);
      },
    };

    const renew = async () => {
      timer = null;
      if (controller.signal.aborted || this.closed) return;
      try {
        const now = Date.now();
        const result = await this.collection.updateOne(
          { key, owner, fence, state: 'pending', request_hash: fingerprint },
          {
            $set: {
              updated_at: new Date(now),
              lease_expires_at: new Date(now + pendingTtlMs),
              expires_at: new Date(now + pendingTtlMs),
            },
          },
        );
        if (matchedCount(result) !== 1) throw leaseLost();
        this.stats.renewals++;
      } catch (error) {
        lost = error?.code === 'MICROSERVICE_IDEMPOTENCY_LEASE_LOST'
          ? error
          : leaseLost(error);
        this.stats.leaseLosses++;
        controller.abort(lost);
        return;
      }
      timer = setTimeout(renew, this.renewEveryMs);
      timer.unref?.();
    };

    if (this.renewPending) {
      timer = setTimeout(renew, this.renewEveryMs);
      timer.unref?.();
    }
    this.leases.add(state);
    return state;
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
        const pendingTtlMs = Number(options.pendingTtlMs || this.pendingTtlMs);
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
              lease_expires_at: new Date(now + pendingTtlMs),
              expires_at: new Date(now + pendingTtlMs),
            },
            $inc: { fence: 1 },
          },
          { returnDocument: 'after' },
        );
        const value = claimed?.value ?? claimed;
        if (value?.owner === owner) {
          this.stats.recovered++;
          return await this.executeOwned(
            key,
            owner,
            Number(value.fence || 1),
            fingerprint,
            work,
            options,
          );
        }
      }

      await sleep(this.pollMs, {
        signal: options.signal,
        ref: options.ref !== false,
      });
    }

    throw Object.assign(
      new Error('Timed out waiting for idempotent operation completion.'),
      { code: 'MICROSERVICE_IDEMPOTENCY_WAIT_TIMEOUT', retryable: true },
    );
  }

  async get(key) { return await this.collection.findOne({ key: String(key) }); }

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
      renewPending: this.renewPending,
      renewEveryMs: this.renewEveryMs,
      activeLeases: this.leases.size,
      stats: { ...this.stats },
    };
  }

  async close() {
    this.closed = true;
    for (const lease of [...this.leases]) lease.close();
    this.leases.clear();
  }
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
function leaseLost(cause = null) {
  return Object.assign(new Error('Idempotency lease was lost before completion.'), {
    code: 'MICROSERVICE_IDEMPOTENCY_LEASE_LOST',
    retryable: true,
    cause,
  });
}
function closedError() {
  return Object.assign(new Error('Idempotency store is closed.'), {
    code: 'MICROSERVICE_IDEMPOTENCY_STORE_CLOSED',
  });
}

export default RawMongoIdempotencyStore;
