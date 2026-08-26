'use strict';

import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  atomicWrite,
  clone,
  ensureInside,
  fileExists,
  readJsonFile,
  sha256,
  stableStringify,
  walk,
} from '../support/index.js';
import {
  PhoneSnapshotConflictError,
  PhoneStudioConfigurationError,
} from '../errors/PhoneStudioError.js';

export class PhoneMessageSnapshotRepository {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.driver = options.driver || 'filesystem';
    this.directory = ensureInside(
      this.root,
      path.resolve(this.root, options.directory || 'storage/framework/phone/messages'),
      'phone message snapshot directory',
    );
    this.collection = options.collection || null;
    this.collectionName = options.collectionName || 'phone_message_snapshots';
    this.db = options.db || null;
    this.dbResolver = typeof options.dbResolver === 'function' ? options.dbResolver : null;
  }

  async init() {
    if (this.driver === 'rawmongo' && !this.collection && !this.db && this.dbResolver) {
      this.db = await this.dbResolver();
    }
    if (this.driver === 'rawmongo' && !this.collection && this.db?.collection) {
      this.collection = this.db.collection(this.collectionName);
    }
    if (this.driver === 'rawmongo' && !this.collection) {
      throw new PhoneStudioConfigurationError(
        'Phone message snapshots use the rawmongo driver, but no database collection is available.',
        { code: 'PHONE_SNAPSHOT_DATABASE_UNAVAILABLE', details: { collection: this.collectionName } },
      );
    }
    if (!['filesystem', 'rawmongo'].includes(this.driver)) {
      throw new PhoneStudioConfigurationError(`Unsupported Phone snapshot driver [${this.driver}].`, {
        code: 'PHONE_SNAPSHOT_DRIVER_UNSUPPORTED',
      });
    }
    return this;
  }

  async put(input = {}) {
    const snapshot = normalizeSnapshot(input);
    if (this.collection) {
      const filter = snapshot.idempotencyKeyHash
        ? { tenant_id: snapshot.tenantId, idempotency_key_hash: snapshot.idempotencyKeyHash }
        : { id: snapshot.id };
      const existing = await first(this.collection, ['findOne'], [filter]);
      if (existing) {
        assertCompatible(existing, snapshot);
        return Object.freeze(existing);
      }
      await first(this.collection, ['insertOne', 'insert'], [toDocument(snapshot)]);
      return snapshot;
    }
    const file = path.join(this.directory, `${snapshot.id}.json`);
    if (await fileExists(file)) {
      const existing = await readJsonFile(file, null);
      assertCompatible(existing, snapshot);
      return Object.freeze(existing);
    }
    await atomicWrite(file, `${JSON.stringify(snapshot, null, 2)}\n`, {
      root: this.root,
      mode: 0o600,
    });
    return snapshot;
  }

  async save(input = {}) { return await this.put(input); }

  async get(id) {
    if (this.collection) return await first(this.collection, ['findOne'], [{ id: String(id) }]);
    return await readJsonFile(path.join(this.directory, `${String(id)}.json`), null);
  }


  async verify(id) {
    const stored = await this.get(id);
    if (!stored) return { ok: false, exists: false, id: String(id), reason: 'snapshot_missing' };
    const normalized = normalizeSnapshot(stored);
    const actual = stored.digest || null;
    const expected = normalized.digest;
    return {
      ok: actual === expected,
      exists: true,
      id: stored.id || String(id),
      digest: actual,
      expected,
      sourceIntegrity: stored.sourceIntegrity || null,
    };
  }

  async list(options = {}) {
    const limit = Math.max(1, Math.min(10_000, Number(options.limit) || 100));
    if (this.collection) {
      const cursor = this.collection.find?.(options.filter || {})?.sort?.({ created_at: -1 })?.limit?.(limit);
      return cursor?.toArray ? await cursor.toArray() : [];
    }
    const files = await walk(this.directory, { extensions: ['.json'] });
    const output = [];
    for (const file of files.sort().slice(-limit).reverse()) output.push(await readJsonFile(file));
    return output;
  }

  snapshot() {
    return {
      driver: this.collection ? 'rawmongo' : this.driver,
      collection: this.collection ? this.collectionName : null,
      directory: this.collection ? null : path.relative(this.root, this.directory).split(path.sep).join('/'),
    };
  }
}


function assertCompatible(existing, incoming) {
  const existingDigest = existing?.digest || existing?.integrity || null;
  const incomingDigest = incoming?.digest || incoming?.integrity || null;
  const existingBody = existing?.renderedChecksum || existing?.bodyChecksum || null;
  const incomingBody = incoming?.renderedChecksum || incoming?.bodyChecksum || null;
  if ((existingDigest && incomingDigest && existingDigest !== incomingDigest)
    || (existingBody && incomingBody && existingBody !== incomingBody)) {
    throw new PhoneSnapshotConflictError(undefined, {
      details: {
        id: incoming?.id || existing?.id || null,
        existingDigest,
        incomingDigest,
        existingBodyChecksum: existingBody,
        incomingBodyChecksum: incomingBody,
      },
    });
  }
}

function normalizeSnapshot(input) {
  const provided = input?.toJSON ? input.toJSON({ includeBody: true }) : input;
  const base = {
    schemaVersion: 1,
    id: provided.id || `pms_${randomUUID()}`,
    messageId: provided.messageId || null,
    definition: provided.definition || null,
    definitionVersion: provided.definitionVersion || 1,
    templateChecksum: provided.templateChecksum || null,
    renderedChecksum: provided.bodyChecksum || provided.renderedChecksum || sha256(String(provided.body || provided.text || '')),
    body: String(provided.body || provided.text || ''),
    encoding: provided.encoding || provided.segmentMetadata?.encoding || null,
    segmentCount: Number(provided.segments || provided.segmentCount || 0),
    segmentMetadata: clone(provided.segmentMetadata || {}),
    category: provided.category || 'transactional',
    channel: provided.channel || 'sms',
    tenantId: provided.tenantId || provided.tenant || null,
    locale: provided.locale || null,
    provider: provided.provider || null,
    recipientHashes: clone(provided.recipientHashes || provided.recipientFingerprints || []),
    idempotencyKeyHash: provided.idempotencyKeyHash || null,
    expiresAt: provided.expiresAt || null,
    policy: clone(provided.policy || {}),
    metadata: clone(provided.metadata || {}),
    createdAt: provided.createdAt || new Date().toISOString(),
    sourceIntegrity: provided.sourceIntegrity || provided.integrity || null,
  };
  return Object.freeze({ ...base, digest: sha256(stableStringify(base)) });
}

function toDocument(snapshot) {
  return {
    ...clone(snapshot),
    tenant_id: snapshot.tenantId,
    idempotency_key_hash: snapshot.idempotencyKeyHash,
    created_at: snapshot.createdAt,
    expires_at: snapshot.expiresAt,
  };
}

async function first(target, names, args, fallback = null) {
  for (const name of names) if (typeof target?.[name] === 'function') return await target[name](...args);
  return fallback;
}

export default PhoneMessageSnapshotRepository;
