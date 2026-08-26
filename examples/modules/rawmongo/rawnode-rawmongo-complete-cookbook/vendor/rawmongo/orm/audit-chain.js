'use strict';

import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';
import { RawMongoTransactionError } from '../errors.js';
import { canonicalize } from '../utils/canonical.js';
import { deepClone } from '../utils/document.js';

const GENESIS = '0'.repeat(64);

function ownedBytes(value) {
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  return Buffer.from(String(value ?? ''), 'utf8');
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''), 'hex');
  const b = Buffer.from(String(right || ''), 'hex');
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

function transactionActive(session) {
  if (!session) return false;
  if (session.inTransaction === true) return true;
  const state = String(session.transactionState || session.state || '').toLowerCase();
  return state === 'in_progress' || state === 'in-progress' || state === 'starting' || state === 'started';
}

function updateCount(result) {
  return Number(result?.matchedCount ?? result?.n ?? result?.modifiedCount ?? 0)
    + Number(result?.upsertedCount ?? (result?.upsertedId != null ? 1 : 0) ?? 0);
}

export class RawMongoAuditVerificationError extends RawMongoTransactionError {
  constructor(message, details = {}) {
    super(message, { code: 'RAWMONGO_AUDIT_CHAIN_INVALID', details });
    this.name = 'RawMongoAuditVerificationError';
  }
}

export class RawMongoAuditChainConflictError extends RawMongoTransactionError {
  constructor(stream, details = {}) {
    super(`RawMongo audit stream [${stream}] changed while appending records.`, {
      code: 'RAWMONGO_AUDIT_CHAIN_CONFLICT',
      retryable: true,
      details: { stream, ...details },
    });
    this.name = 'RawMongoAuditChainConflictError';
  }
}

/**
 * Purpose-separated, tamper-evident audit record chain. The chain deliberately
 * signs a canonical representation that excludes the integrity envelope itself.
 */
export class RawMongoAuditChain {
  constructor(options = {}) {
    const source = options.secret ?? options.key;
    if (source == null) throw new TypeError('RawMongoAuditChain requires a secret key.');
    const input = ownedBytes(source);
    const minimumKeyBytes = Math.max(16, Number(options.minimumKeyBytes || 32));
    if (input.byteLength < minimumKeyBytes) {
      input.fill(0);
      throw new TypeError(`RawMongoAuditChain key must contain at least ${minimumKeyBytes} bytes.`);
    }
    this.keyId = String(options.keyId || options.kid || 'rawmongo-audit-v1');
    this.stream = String(options.stream || 'application');
    this.algorithm = 'hmac-sha256';
    this.schemaVersion = 1;
    this._key = Buffer.from(hkdfSync(
      'sha256',
      input,
      Buffer.from(`rawnode:rawmongo:audit:salt:${this.keyId}`, 'utf8'),
      Buffer.from(`rawnode:rawmongo:audit:${this.stream}:${this.keyId}`, 'utf8'),
      32,
    ));
    input.fill(0);
    this._heads = new Map([[this.stream, Object.freeze({ hash: options.previousHash || GENESIS, sequence: Number(options.sequence || 0) })]]);
    this.stats = { sealed: 0, verified: 0, rejected: 0 };
  }

  head(stream = this.stream) {
    return this._heads.get(String(stream)) || Object.freeze({ hash: GENESIS, sequence: 0 });
  }

  setHead(stream, hash, sequence = 0) {
    const name = String(stream || this.stream);
    const normalized = String(hash || GENESIS);
    if (!/^[a-f0-9]{64}$/i.test(normalized)) throw new TypeError('Audit chain head must be a SHA-256 hex digest.');
    const value = Object.freeze({ hash: normalized.toLowerCase(), sequence: Math.max(0, Number(sequence) || 0) });
    this._heads.set(name, value);
    return value;
  }

  seal(record, options = {}) {
    const stream = String(options.stream || this.stream);
    const head = options.previousHash == null && options.sequence == null
      ? this.head(stream)
      : { hash: String(options.previousHash || GENESIS), sequence: Math.max(0, Number(options.sequence || 1) - 1) };
    const sequence = Math.max(1, Number(options.sequence || head.sequence + 1));
    const body = withoutIntegrity(record);
    const payload = {
      schemaVersion: this.schemaVersion,
      stream,
      sequence,
      previousHash: head.hash,
      keyId: this.keyId,
      record: body,
    };
    const hash = createHmac('sha256', this._key).update(canonicalize(payload)).digest('hex');
    const sealed = {
      ...deepClone(body),
      integrity: Object.freeze({
        schema_version: this.schemaVersion,
        algorithm: this.algorithm,
        key_id: this.keyId,
        stream,
        sequence,
        previous_hash: head.hash,
        hash,
      }),
    };
    if (options.advance !== false) this.setHead(stream, hash, sequence);
    this.stats.sealed++;
    return sealed;
  }

  sealBatch(records, options = {}) {
    const list = (Array.isArray(records) ? records : [records]).filter(Boolean);
    const stream = String(options.stream || this.stream);
    let previousHash = String(options.previousHash || this.head(stream).hash || GENESIS);
    let sequence = Math.max(1, Number(options.sequence || this.head(stream).sequence + 1));
    const sealed = [];
    for (const record of list) {
      const item = this.seal(record, { stream, previousHash, sequence, advance: false });
      sealed.push(item);
      previousHash = item.integrity.hash;
      sequence++;
    }
    if (sealed.length && options.advance !== false) {
      const last = sealed.at(-1);
      this.setHead(stream, last.integrity.hash, last.integrity.sequence);
    }
    return sealed;
  }

  verify(record, options = {}) {
    const integrity = record?.integrity;
    if (!integrity || integrity.algorithm !== this.algorithm || integrity.key_id !== this.keyId) {
      this.stats.rejected++;
      if (options.throw !== false) throw new RawMongoAuditVerificationError('Audit record integrity metadata is missing or incompatible.', { integrity });
      return false;
    }
    const payload = {
      schemaVersion: Number(integrity.schema_version || 1),
      stream: String(integrity.stream),
      sequence: Number(integrity.sequence),
      previousHash: String(integrity.previous_hash),
      keyId: String(integrity.key_id),
      record: withoutIntegrity(record),
    };
    const expected = createHmac('sha256', this._key).update(canonicalize(payload)).digest('hex');
    const ok = safeEqual(expected, integrity.hash);
    if (ok) this.stats.verified++;
    else this.stats.rejected++;
    if (!ok && options.throw !== false) {
      throw new RawMongoAuditVerificationError('Audit record hash verification failed.', {
        stream: integrity.stream,
        sequence: integrity.sequence,
        recordId: record?._id ?? null,
      });
    }
    return ok;
  }

  verifyChain(records, options = {}) {
    const list = [...(records || [])].sort((left, right) => Number(left?.integrity?.sequence || 0) - Number(right?.integrity?.sequence || 0));
    let previousHash = String(options.previousHash || GENESIS);
    let expectedSequence = Math.max(1, Number(options.sequence || 1));
    for (const record of list) {
      const integrity = record?.integrity;
      if (String(integrity?.previous_hash || '') !== previousHash || Number(integrity?.sequence) !== expectedSequence) {
        this.stats.rejected++;
        if (options.throw !== false) {
          throw new RawMongoAuditVerificationError('Audit chain continuity verification failed.', {
            expectedSequence,
            actualSequence: integrity?.sequence ?? null,
            expectedPreviousHash: previousHash,
            actualPreviousHash: integrity?.previous_hash ?? null,
          });
        }
        return false;
      }
      if (!this.verify(record, options)) return false;
      previousHash = integrity.hash;
      expectedSequence++;
    }
    return true;
  }

  snapshot() {
    return Object.freeze({
      algorithm: this.algorithm,
      keyId: this.keyId,
      stream: this.stream,
      heads: Object.freeze(Object.fromEntries(this._heads)),
      stats: Object.freeze({ ...this.stats }),
    });
  }

  close() {
    this._key.fill(0);
    this._heads.clear();
  }

  [Symbol.dispose]() { this.close(); }
}

/**
 * Transactional audit ledger. A per-stream head document is updated with an
 * optimistic version/sequence filter in the same MongoDB transaction as the
 * sealed audit records, preventing forks across application nodes.
 */
export class RawMongoAuditLedger {
  constructor(clientOrDb, options = {}) {
    if (!clientOrDb) throw new TypeError('RawMongoAuditLedger requires a MongoClient or Db.');
    this.db = typeof clientOrDb.collection === 'function'
      ? clientOrDb
      : clientOrDb.db(options.dbName || clientOrDb.s?.defaultDb);
    this.collection = options.collectionHandle || this.db.collection(options.collection || 'rawmongo_audit');
    this.stateCollection = options.stateCollectionHandle || this.db.collection(options.stateCollection || 'rawmongo_audit_heads');
    this.chain = options.chain instanceof RawMongoAuditChain ? options.chain : new RawMongoAuditChain(options.chain || options);
    this.stream = String(options.stream || this.chain.stream);
    this.requireTransaction = options.requireTransaction !== false;
    this.stats = { appends: 0, records: 0, conflicts: 0 };
  }

  async append(records, options = {}) {
    const list = (Array.isArray(records) ? records : [records]).filter(Boolean);
    if (!list.length) return [];
    const session = options.session || null;
    if (this.requireTransaction && !transactionActive(session)) {
      throw new RawMongoTransactionError('Tamper-evident audit ledger appends require an active MongoDB transaction.', {
        code: 'RAWMONGO_AUDIT_TRANSACTION_REQUIRED',
        details: { stream: this.stream, records: list.length },
      });
    }
    const stream = String(options.stream || this.stream);
    const state = await this.stateCollection.findOne({ _id: stream }, { session }) || null;
    const version = Number(state?.version || 0);
    const sequence = Number(state?.sequence || 0);
    const previousHash = String(state?.last_hash || GENESIS);
    const sealed = this.chain.sealBatch(list, {
      stream,
      previousHash,
      sequence: sequence + 1,
      advance: false,
    });
    const last = sealed.at(-1);
    const filter = state
      ? { _id: stream, version, sequence, last_hash: previousHash }
      : { _id: stream, version: { $exists: false } };
    let result;
    try {
      result = await this.stateCollection.updateOne(filter, {
        $setOnInsert: { _id: stream, created_at: new Date() },
        $set: {
          version: version + 1,
          sequence: last.integrity.sequence,
          last_hash: last.integrity.hash,
          last_record_id: last._id ?? null,
          key_id: this.chain.keyId,
          algorithm: this.chain.algorithm,
          updated_at: new Date(),
        },
      }, { session, upsert: state == null });
    } catch (cause) {
      this.stats.conflicts++;
      throw new RawMongoAuditChainConflictError(stream, { cause: cause?.message || String(cause) });
    }
    if (updateCount(result) !== 1) {
      this.stats.conflicts++;
      throw new RawMongoAuditChainConflictError(stream, { version, sequence });
    }
    if (sealed.length === 1) await this.collection.insertOne(sealed[0], { session });
    else await this.collection.insertMany(sealed, { session, ordered: true });
    this.chain.setHead(stream, last.integrity.hash, last.integrity.sequence);
    this.stats.appends++;
    this.stats.records += sealed.length;
    return sealed;
  }

  async verify(options = {}) {
    const filter = { 'integrity.stream': String(options.stream || this.stream) };
    const rows = await this.collection.find(filter, {
      sort: { 'integrity.sequence': 1 },
      limit: options.limit,
      session: options.session,
    }).toArray();
    const start = Number(rows[0]?.integrity?.sequence || 1);
    const previousHash = options.previousHash || rows[0]?.integrity?.previous_hash || GENESIS;
    const ok = this.chain.verifyChain(rows, { previousHash, sequence: start, throw: options.throw });
    return Object.freeze({ ok, records: rows.length, stream: filter['integrity.stream'], firstSequence: rows[0]?.integrity?.sequence ?? null, lastSequence: rows.at(-1)?.integrity?.sequence ?? null });
  }

  snapshot() {
    return Object.freeze({ stream: this.stream, requireTransaction: this.requireTransaction, chain: this.chain.snapshot(), stats: Object.freeze({ ...this.stats }) });
  }
}

function withoutIntegrity(record) {
  if (!record || typeof record !== 'object') return record;
  const copy = deepClone(record);
  delete copy.integrity;
  return copy;
}

export const RAWMONGO_AUDIT_GENESIS_HASH = GENESIS;
export default RawMongoAuditChain;
