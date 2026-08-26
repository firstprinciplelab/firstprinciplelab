'use strict';

import { futureDate, randomId } from '../../support.js';
import { deepFreeze } from '../support.js';
import { MemoryAtomicStore } from './MemoryAtomicStore.js';

/** Atomic issuer/consumer for reset, verification, MFA, magic-link, and approval credentials. */
export class OneTimeCredentialStore {
  constructor(options = {}) {
    if (!options.hasher) throw new TypeError('OneTimeCredentialStore requires a hasher.');
    this.hasher = options.hasher;
    this.ownsStore = options.ownsStore ?? !options.store;
    this.store = options.store || new MemoryAtomicStore({ name: 'auth-one-time-memory', ...(options.memory || {}) });
    this.prefix = options.prefix || 'auth:one-time:';
    this.defaultTtl = options.ttl || '30m';
    this.tokenBytes = Math.max(16, Number(options.tokenBytes || 32));
    this.defaultMaxAttempts = Math.max(1, Number(options.maxAttempts || 5));
    this.maxMetadataBytes = Math.max(128, Number(options.maxMetadataBytes || 16 * 1024));
    this.stats = { issued: 0, consumed: 0, invalid: 0, expired: 0, reused: 0, revoked: 0, conflicts: 0 };
  }

  async issue(purpose, subjectId, options = {}) {
    if (subjectId == null || subjectId === '') throw new TypeError('One-time credentials require a subject identifier.');
    const id = String(options.id || randomId('otc'));
    const plain = options.token || await this.hasher.generateToken(options.bytes || this.tokenBytes, 'base64url');
    const expiresAt = options.expiresAt ? new Date(options.expiresAt) : futureDate(options.ttl || this.defaultTtl);
    if (!expiresAt || Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
      throw Object.assign(new Error('One-time credential expiry must be in the future.'), { code: 'AUTH_ONE_TIME_EXPIRY_INVALID' });
    }
    const metadata = safeMetadata(options.metadata || {}, this.maxMetadataBytes);
    const record = {
      id,
      purpose: String(purpose),
      subjectId: String(subjectId),
      tokenHash: this.hasher.tokenHash(plain, options.hash || {}),
      attempts: 0,
      maxAttempts: Math.max(1, Number(options.maxAttempts || this.defaultMaxAttempts)),
      createdAt: new Date(),
      expiresAt,
      metadata,
    };
    const result = await this.store.put(this.key(purpose, id), record, {
      ttlMs: Math.max(1, expiresAt.getTime() - Date.now()),
      ifAbsent: true,
    });
    if (!result.ok) throw Object.assign(new Error('One-time credential ID collision.'), { code: 'AUTH_ONE_TIME_COLLISION' });
    this.stats.issued++;
    return deepFreeze({ id, token: `${id}|${plain}`, expiresAt, purpose: String(purpose), subjectId: String(subjectId) });
  }

  async consume(purpose, tokenString, options = {}) {
    const parsed = parseToken(tokenString);
    if (!parsed) return this._failure('malformed');
    const key = this.key(purpose, parsed.id);
    const expectedPurpose = String(purpose);
    const suppliedHash = this.hasher.tokenHash(parsed.token, options.hash || {});

    for (let attempt = 0; attempt < 8; attempt++) {
      const current = await this.store.get(key);
      if (!current || current.purpose !== expectedPurpose) return this._failure('missing');
      if (new Date(current.expiresAt).getTime() <= Date.now()) {
        await this.store.consumeExpected(key, current);
        this.stats.expired++;
        return { ok: false, reason: 'expired' };
      }

      if (!this.hasher.secureCompare(suppliedHash, String(current.tokenHash || ''))) {
        const attempts = Number(current.attempts || 0) + 1;
        if (attempts >= Number(current.maxAttempts || this.defaultMaxAttempts)) {
          const removed = await this.store.consumeExpected(key, current);
          if (!removed.ok) { this.stats.conflicts++; continue; }
          this.stats.invalid++;
          return { ok: false, reason: 'invalid', attempts, exhausted: true };
        }
        const updated = { ...current, attempts, updatedAt: new Date() };
        const changed = await this.store.compareExchange(key, current, updated, {
          ttlMs: Math.max(1, new Date(current.expiresAt).getTime() - Date.now()),
        });
        if (!changed.ok) { this.stats.conflicts++; continue; }
        this.stats.invalid++;
        return { ok: false, reason: 'invalid', attempts, exhausted: false };
      }

      const consumed = await this.store.consumeExpected(key, current);
      if (!consumed.ok) { this.stats.reused++; return { ok: false, reason: 'reused' }; }
      this.stats.consumed++;
      return deepFreeze({
        ok: true,
        record: consumed.value,
        subjectId: consumed.value.subjectId,
        metadata: consumed.value.metadata,
      });
    }

    this.stats.conflicts++;
    return { ok: false, reason: 'conflict' };
  }

  key(purpose, id) { return `${this.prefix}${String(purpose)}:${String(id)}`; }

  async revoke(purpose, id) {
    const revoked = await this.store.delete(this.key(purpose, id));
    if (revoked) this.stats.revoked++;
    return revoked;
  }

  async health() {
    const store = await this.store.health?.() || { ok: true, atomic: false };
    return { ok: store.ok !== false && store.atomic === true, purposeSeparated: true, stats: { ...this.stats }, store };
  }
  snapshot() { return deepFreeze({ prefix: this.prefix, defaultTtl: this.defaultTtl, tokenBytes: this.tokenBytes, defaultMaxAttempts: this.defaultMaxAttempts, stats: { ...this.stats } }); }
  async close() { if (this.ownsStore) await this.store.close?.(); }
  _failure(reason) { if (reason !== 'missing') this.stats.invalid++; return { ok: false, reason }; }
}

function parseToken(value) {
  if (typeof value !== 'string') return null;
  const index = value.indexOf('|');
  return index > 0 && index < value.length - 1
    ? { id: value.slice(0, index), token: value.slice(index + 1) }
    : null;
}
function safeMetadata(value, maximum) {
  const source = value && typeof value === 'object' ? value : {};
  const output = {};
  for (const [key, item] of Object.entries(source)) {
    if (/token|password|secret|cookie|authorization|hash|credential/i.test(key)) continue;
    output[key] = item;
  }
  if (Buffer.byteLength(JSON.stringify(output)) > maximum) throw Object.assign(new Error('One-time credential metadata is too large.'), { code: 'AUTH_ONE_TIME_METADATA_TOO_LARGE' });
  return output;
}

export default OneTimeCredentialStore;
