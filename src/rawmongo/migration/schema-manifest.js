'use strict';

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { canonicalize } from '../utils/canonical.js';
import { RawMongoMigrationError } from '../errors.js';

function clone(value) {
  return value == null ? value : structuredClone(value);
}
function sortedObject(value = {}) {
  return Object.fromEntries(Object.entries(value || {}).sort(([a], [b]) => a.localeCompare(b)));
}
function normalizeIndex(index = {}) {
  const sourceKey = index.key || index.fields || index.columns || {};
  const keyEntries = Array.isArray(sourceKey)
    ? sourceKey.map((entry) => Array.isArray(entry) ? [String(entry[0]), entry[1]] : [String(entry), 1])
    : Object.entries(sourceKey).map(([field, direction]) => [field, direction]);
  const key = Object.fromEntries(keyEntries);
  const options = { ...(index.options || index) };
  delete options.key; delete options.fields; delete options.columns; delete options.ns; delete options.v;
  return Object.freeze({
    key: Object.freeze(key),
    keyEntries: Object.freeze(keyEntries.map((entry) => Object.freeze(entry))),
    options: Object.freeze(sortedObject(options)),
  });
}
function normalizeCollection(collection = {}) {
  const indexes = (collection.indexes || []).map(normalizeIndex).sort((a, b) => String(a.options.name || '').localeCompare(String(b.options.name || '')) || canonicalize(a.key).localeCompare(canonicalize(b.key)));
  return Object.freeze({
    name: String(collection.name || collection.collection || ''),
    type: String(collection.type || 'collection'),
    options: Object.freeze(sortedObject(clone(collection.options || {}))),
    validator: clone(collection.validator || collection.options?.validator || null),
    indexes: Object.freeze(indexes),
    metadata: Object.freeze(sortedObject(clone(collection.metadata || {}))),
  });
}

/** Canonical, hash-addressed schema contract shared by runtime, Studio and deploys. */
export class SchemaManifest {
  constructor(input = {}, options = {}) {
    const collections = (input.collections || []).map(normalizeCollection).sort((a, b) => a.name.localeCompare(b.name));
    this.schemaVersion = Number(input.schemaVersion ?? input.version ?? 1);
    this.application = input.application || options.application || null;
    this.buildId = input.buildId || options.buildId || null;
    this.database = input.database || options.database || null;
    this.generatedAt = input.generatedAt || new Date().toISOString();
    this.collections = Object.freeze(collections);
    this.metadata = Object.freeze(sortedObject(clone(input.metadata || {})));
    this.digestAlgorithm = 'sha256';
    this.digest = this.calculateDigest();
    this.signature = input.signature || null;
    Object.freeze(this);
  }

  unsignedPayload() {
    return { schemaVersion: this.schemaVersion, application: this.application, buildId: this.buildId, database: this.database, collections: this.collections, metadata: this.metadata };
  }
  calculateDigest() { return createHash('sha256').update(canonicalize(this.unsignedPayload())).digest('hex'); }
  sign(secret, options = {}) {
    const key = Buffer.isBuffer(secret) ? secret : Buffer.from(String(secret || ''));
    if (key.length < 16) throw new RawMongoMigrationError('Schema manifest signing key must be at least 16 bytes.', { code: 'RAWMONGO_SCHEMA_MANIFEST_KEY_WEAK' });
    const signature = createHmac('sha256', key).update(this.digest).digest('base64url');
    return new SchemaManifest({ ...this.toJSON(), signature: { algorithm: 'hmac-sha256', keyId: options.keyId || 'rawmongo-schema-v1', value: signature } });
  }
  verify(secret) {
    if (!this.signature?.value) return false;
    const key = Buffer.isBuffer(secret) ? secret : Buffer.from(String(secret || ''));
    const expected = createHmac('sha256', key).update(this.digest).digest();
    let actual;
    try { actual = Buffer.from(this.signature.value, 'base64url'); } catch { return false; }
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }
  diff(otherInput) { return this.compare(otherInput); }

  compare(otherInput) {
    const other = otherInput instanceof SchemaManifest ? otherInput : new SchemaManifest(otherInput);
    const current = new Map(this.collections.map((item) => [item.name, item]));
    const target = new Map(other.collections.map((item) => [item.name, item]));
    const changes = [];
    for (const [name, desired] of target) {
      const actual = current.get(name);
      if (!actual) { changes.push(Object.freeze({ type: 'createCollection', collection: name, safety: 'safe' })); continue; }
      if (canonicalize(actual.options) !== canonicalize(desired.options)) changes.push(Object.freeze({ type: 'changeCollectionOptions', collection: name, safety: 'review', before: actual.options, after: desired.options }));
      const actualIndexes = new Map(actual.indexes.map((index) => [index.options.name || canonicalize(index.key), index]));
      const desiredIndexes = new Map(desired.indexes.map((index) => [index.options.name || canonicalize(index.key), index]));
      for (const [id, index] of desiredIndexes) {
        if (!actualIndexes.has(id)) changes.push(Object.freeze({ type: 'createIndex', collection: name, index, safety: 'online' }));
        else if (canonicalize(actualIndexes.get(id)) !== canonicalize(index)) changes.push(Object.freeze({ type: 'rebuildIndex', collection: name, index, safety: 'index-rebuild' }));
      }
      for (const [id, index] of actualIndexes) if (!desiredIndexes.has(id)) changes.push(Object.freeze({ type: 'dropIndex', collection: name, index, safety: 'destructive' }));
    }
    for (const name of current.keys()) if (!target.has(name)) changes.push(Object.freeze({ type: 'dropCollection', collection: name, safety: 'destructive' }));
    return Object.freeze({ ok: changes.length === 0, from: this.digest, to: other.digest, changes: Object.freeze(changes) });
  }
  toJSON() { return { schemaVersion: this.schemaVersion, application: this.application, buildId: this.buildId, database: this.database, generatedAt: this.generatedAt, collections: this.collections, metadata: this.metadata, digestAlgorithm: this.digestAlgorithm, digest: this.digest, signature: this.signature }; }
  static from(input, options = {}) { return input instanceof this ? input : new this(input, options); }
  static compile(input, options = {}) { return this.from(input, options); }
}

export default SchemaManifest;
