'use strict';

import { randomId, sleep } from '../support/safe.js';

export class RawMongoInbox {
  constructor(database, options = {}) {
    if (!database) throw new TypeError('RawMongoInbox requires a database.');
    this.database = database;
    this.collectionName = options.collection || 'microservice_inbox';
    this.collection = resolveCollection(database, this.collectionName);
    this.ttlMs = Math.max(1, Number(options.ttlMs) || 86_400_000);
    this.processingTtlMs = Math.max(1, Number(options.processingTtlMs) || 60_000);
    this.renewProcessing = options.renewProcessing !== false;
    this.renewEveryMs = Math.max(10, Number(options.renewEveryMs) || Math.floor(this.processingTtlMs / 3));
    this.pollMs = Math.max(5, Number(options.pollMs) || 25);
    this.owners = new Map();
    this.closed = false;
    this.stats = { admitted: 0, duplicates: 0, reclaimed: 0, completed: 0, failed: 0, waited: 0, waitTimeouts: 0, renewals: 0, renewalFailures: 0, leaseLost: 0 };
  }

  async begin(id, metadata = {}) {
    if (this.closed) throw inboxError('Inbox is closed.', 'MICROSERVICE_INBOX_CLOSED');
    const key = String(id);
    const now = Date.now();
    const owner = randomId('inbox-owner');
    const repeatable = repeatableDelivery(metadata?.delivery);
    const expiresAt = new Date(now + this.ttlMs);
    const leaseExpiresAt = new Date(repeatable ? now + this.processingTtlMs : now + this.ttlMs);
    try {
      await this.collection.insertOne({
        message_id: key,
        service: metadata.service || null,
        operation: metadata.operation || null,
        correlation_id: metadata.correlationId || null,
        state: 'processing',
        owner,
        fence: 1,
        metadata,
        created_at: new Date(now),
        updated_at: new Date(now),
        lease_expires_at: leaseExpiresAt,
        expires_at: expiresAt,
      });
      this.owners.set(key, { owner, fence: 1, delivery: metadata?.delivery || null, timer: null });
      this.stats.admitted++;
      this.startRenewal(key);
      return true;
    } catch (error) {
      if (!duplicateKey(error)) throw error;
    }

    if (repeatable) {
      const value = await this.collection.updateOne(
        {
          message_id: key,
          state: 'processing',
          lease_expires_at: { $lte: new Date(now) },
          'metadata.delivery': { $in: ['at-least-once', 'request-ack'] },
        },
        {
          $set: {
            owner,
            service: metadata.service || null,
            operation: metadata.operation || null,
            correlation_id: metadata.correlationId || null,
            metadata,
            updated_at: new Date(now),
            lease_expires_at: leaseExpiresAt,
            expires_at: expiresAt,
          },
          $inc: { fence: 1 },
        },
      );
      if (matchedCount(value) > 0) {
        const record = await this.collection.findOne({ message_id: key });
        const fence = Number(record?.fence || 1);
        this.owners.set(key, { owner, fence, delivery: metadata?.delivery || null, timer: null });
        this.stats.reclaimed++;
        this.startRenewal(key);
        return true;
      }
    }

    this.stats.duplicates++;
    return false;
  }

  async renew(id) {
    const key = String(id);
    const lease = this.owners.get(key);
    if (!lease || !repeatableDelivery(lease.delivery)) return false;
    const now = Date.now();
    const value = await this.collection.updateOne(
      { message_id: key, state: 'processing', owner: lease.owner, fence: lease.fence },
      { $set: { updated_at: new Date(now), lease_expires_at: new Date(now + this.processingTtlMs), expires_at: new Date(now + this.ttlMs) } },
    );
    if (matchedCount(value) > 0) { this.stats.renewals++; return true; }
    this.stats.renewalFailures++;
    this.stats.leaseLost++;
    this.stopRenewal(key);
    return false;
  }

  async get(id) { return normalizeRecord(await this.collection.findOne({ message_id: String(id) })); }

  async complete(id, result = null) {
    const key = String(id);
    const lease = this.owners.get(key);
    this.stopRenewal(key);
    const now = Date.now();
    const filter = { message_id: key, state: 'processing', ...(lease ? { owner: lease.owner, fence: lease.fence } : {}) };
    const value = await this.collection.updateOne(filter, { $set: { state: 'completed', result, owner: null, lease_expires_at: null, completed_at: new Date(now), updated_at: new Date(now), expires_at: new Date(now + this.ttlMs) } });
    this.owners.delete(key);
    const updated = matchedCount(value) > 0;
    if (updated) this.stats.completed++; else if (lease) this.stats.leaseLost++;
    return updated;
  }

  async fail(id, error = null, options = {}) {
    const key = String(id);
    const lease = this.owners.get(key);
    this.stopRenewal(key);
    this.stats.failed++;
    const filter = { message_id: key, state: 'processing', ...(lease ? { owner: lease.owner, fence: lease.fence } : {}) };
    let value;
    if (options.retain !== true) value = await this.collection.deleteOne(filter);
    else {
      const now = Date.now();
      value = await this.collection.updateOne(filter, { $set: { state: 'failed', error: normalizeError(error), owner: null, lease_expires_at: null, failed_at: new Date(now), updated_at: new Date(now), expires_at: new Date(now + this.ttlMs) } });
    }
    this.owners.delete(key);
    const updated = options.retain !== true ? deletedCount(value) > 0 : matchedCount(value) > 0;
    if (!updated && lease) this.stats.leaseLost++;
    return updated;
  }

  async wait(id, options = {}) {
    const deadlineAt = Number(options.deadlineAt || Date.now() + this.ttlMs);
    this.stats.waited++;
    while (Date.now() < deadlineAt) {
      if (options.signal?.aborted) throw options.signal.reason instanceof Error ? options.signal.reason : inboxError('Inbox wait aborted.', 'MICROSERVICE_INBOX_WAIT_ABORTED');
      const record = await this.get(id);
      if (!record || record.state !== 'processing') return record;
      if (reclaimable(record, Date.now())) return record;
      await sleep(Math.min(this.pollMs, Math.max(1, deadlineAt - Date.now())), { signal: options.signal, ref: options.ref !== false });
    }
    this.stats.waitTimeouts++;
    throw inboxError(`Timed out waiting for inbox message '${id}'.`, 'MICROSERVICE_INBOX_WAIT_TIMEOUT', true);
  }

  startRenewal(id) {
    const lease = this.owners.get(String(id));
    if (!lease || !this.renewProcessing || !repeatableDelivery(lease.delivery)) return;
    const tick = async () => {
      lease.timer = null;
      try { if (!await this.renew(id)) return; }
      catch { this.stats.renewalFailures++; this.stopRenewal(id); return; }
      lease.timer = setTimeout(tick, this.renewEveryMs);
      lease.timer.unref?.();
    };
    lease.timer = setTimeout(tick, this.renewEveryMs);
    lease.timer.unref?.();
  }
  stopRenewal(id) { const lease = this.owners.get(String(id)); if (lease?.timer) clearTimeout(lease.timer); if (lease) lease.timer = null; }

  snapshot() { return { driver: 'rawmongo', collection: this.collectionName, ttlMs: this.ttlMs, processingTtlMs: this.processingTtlMs, renewProcessing: this.renewProcessing, renewEveryMs: this.renewEveryMs, pollMs: this.pollMs, owned: this.owners.size, stats: { ...this.stats } }; }
  async close() { this.closed = true; for (const id of this.owners.keys()) this.stopRenewal(id); this.owners.clear(); }
}

function resolveCollection(database, name) { if (typeof database.collection === 'function') return database.collection(name); if (typeof database.db === 'function') return database.db().collection(name); if (database[name]) return database[name]; throw new TypeError(`RawMongo database cannot resolve collection '${name}'.`); }
function duplicateKey(error) { return error?.code === 11000 || /duplicate\s+key/i.test(error?.message || ''); }
function matchedCount(result) { return Number(result?.matchedCount ?? result?.modifiedCount ?? result?.result?.n ?? 0); }
function deletedCount(result) { return Number(result?.deletedCount ?? result?.result?.n ?? 0); }
function repeatableDelivery(mode) { return mode === 'at-least-once' || mode === 'request-ack'; }
function reclaimable(record, now) { return record?.state === 'processing' && repeatableDelivery(record.metadata?.delivery) && Number(record.lease_expires_at || record.leaseExpiresAt || 0) <= now; }
function normalizeError(error) { return { code: error?.code || null, message: error?.message || String(error), retryable: error?.retryable === true, delivery: error?.delivery || null }; }
function normalizeRecord(value) { if (!value) return null; const record = structuredClone(value); for (const key of ['created_at', 'updated_at', 'expires_at', 'lease_expires_at', 'completed_at', 'failed_at']) if (record[key] instanceof Date) record[key] = record[key].getTime(); return record; }
function inboxError(message, code, retryable = false) { return Object.assign(new Error(message), { code, retryable }); }

export default RawMongoInbox;
