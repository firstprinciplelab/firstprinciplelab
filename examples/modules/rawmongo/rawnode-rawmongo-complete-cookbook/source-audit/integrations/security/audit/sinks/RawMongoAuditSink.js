'use strict';

import { redact } from '../../support/safe.js';

/**
 * Durable and idempotent audit sink for RawMongo-compatible collections.
 *
 * SecurityAudit deliberately retries an entire fan-out batch if any required
 * sink fails. This sink therefore uses the immutable event id as its
 * idempotency key so a successful first write is safe to replay.
 */
export class RawMongoAuditSink {
  constructor(database, options = {}) {
    if (!database) throw new TypeError('RawMongoAuditSink requires a database binding.');
    this.database = database;
    this.collectionName = options.collection || 'security_audit';
    this.name = options.name || 'rawmongo';
    this.ordered = options.ordered === true;
    this.stats = { written: 0, batches: 0, replays: 0, errors: 0 };
  }

  collection() {
    const db = typeof this.database.db === 'function' ? this.database.db() : this.database;
    return db?.collection?.(this.collectionName)
      || db?.table?.(this.collectionName)
      || this.database?.collection?.(this.collectionName)
      || this.database?.table?.(this.collectionName)
      || null;
  }

  async write(entry) { return await this.writeBatch([entry]); }

  async writeBatch(entries) {
    if (!entries.length) return 0;
    const collection = this.collection();
    if (!collection) throw new Error(`Security audit collection '${this.collectionName}' is unavailable.`);
    const documents = entries.map(toDocument);
    try {
      if (typeof collection.bulkWrite === 'function') {
        const result = await collection.bulkWrite(documents.map((document) => ({
          updateOne: {
            filter: { id: document.id },
            update: { $setOnInsert: document },
            upsert: true,
          },
        })), { ordered: this.ordered });
        this.stats.replays += replayCount(result, documents.length);
      } else if (typeof collection.updateOne === 'function') {
        for (const document of documents) {
          const result = await collection.updateOne(
            { id: document.id },
            { $setOnInsert: document },
            { upsert: true },
          );
          this.stats.replays += replayCount(result, 1);
        }
      } else if (typeof collection.insertOne === 'function') {
        for (const document of documents) {
          try { await collection.insertOne(document); }
          catch (error) {
            if (!isDuplicate(error)) throw error;
            this.stats.replays++;
          }
        }
      } else if (typeof collection.insertMany === 'function') {
        // Compatibility fallback for minimal collection adapters. A duplicate
        // error is treated as an idempotent replay only when every document can
        // be proven to exist by immutable event id.
        try { await collection.insertMany(documents, { ordered: this.ordered }); }
        catch (error) {
          if (!isDuplicate(error) || typeof collection.findOne !== 'function') throw error;
          for (const document of documents) {
            if (!await collection.findOne({ id: document.id })) throw error;
            this.stats.replays++;
          }
        }
      } else {
        throw new TypeError('RawMongo audit collection does not expose bulkWrite(), updateOne(), insertOne(), or insertMany().');
      }
      this.stats.written += documents.length;
      this.stats.batches++;
      return documents.length;
    } catch (error) {
      this.stats.errors++;
      throw error;
    }
  }

  async health() {
    try {
      return { ok: !!this.collection(), ready: !!this.collection(), live: true, name: this.name, distributed: true, idempotent: true, collection: this.collectionName, stats: { ...this.stats } };
    } catch (error) {
      return { ok: false, ready: false, live: true, name: this.name, distributed: true, idempotent: true, collection: this.collectionName, error: error?.message || String(error), stats: { ...this.stats } };
    }
  }

  snapshot() { return { name: this.name, collection: this.collectionName, distributed: true, idempotent: true, stats: { ...this.stats } }; }
  async close() {}
}

function toDocument(entry) {
  const event = entry?.event || {};
  return {
    id: event.id,
    name: event.name,
    category: event.category,
    action: event.action,
    outcome: event.outcome,
    severity: event.severity,
    occurred_at: event.occurredAt ? new Date(event.occurredAt) : new Date(),
    tenant_id: event.tenant?.id || null,
    tenant_fingerprint: event.tenant?.fingerprint || null,
    actor_fingerprint: event.actor?.fingerprint || null,
    subject_fingerprint: event.subject?.fingerprint || null,
    request_id: event.trace?.requestId || null,
    correlation_id: event.trace?.correlationId || null,
    incident_id: event.incident?.id || null,
    sequence: entry?.chain?.sequence || null,
    previous_hash: entry?.chain?.previousHash || event.previousHash || null,
    hash: entry?.chain?.hash || event.hash || null,
    stream: entry?.chain?.stream || null,
    event: redact(event),
  };
}

function replayCount(result, attempted) {
  const upserted = Number(result?.upsertedCount ?? result?.upserted ?? result?.nUpserted ?? 0) || 0;
  const matched = Number(result?.matchedCount ?? result?.matched ?? result?.nMatched ?? 0) || 0;
  if (matched > 0) return Math.min(attempted, matched);
  return Math.max(0, attempted - upserted);
}

function isDuplicate(error) {
  return error?.code === 11000 || error?.code === 11001 || /duplicate key|E11000/i.test(error?.message || '');
}

export default RawMongoAuditSink;
