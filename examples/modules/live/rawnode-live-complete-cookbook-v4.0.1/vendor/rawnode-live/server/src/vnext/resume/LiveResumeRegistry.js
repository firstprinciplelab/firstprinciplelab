// src/live/src/vnext/resume/LiveResumeRegistry.js
'use strict';

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Bounded in-process resume registry.
 *
 * It restores negotiated protocol, authorized rooms and operation status after
 * a transient reconnect to the same process. A missing record produces an
 * explicit rehydrate response rather than pretending recovery succeeded.
 */
export class LiveResumeRegistry {
  constructor(options = {}) {
    this.secret = String(options.secret || '');
    if (!this.secret) throw new TypeError('LiveResumeRegistry requires a signing secret.');
    this.maxEntries = integer(options.maxEntries, 20_000, 1);
    this.ttlMs = integer(options.ttlMs, 5 * 60_000, 1_000);
    this.clock = typeof options.clock === 'function' ? options.clock : Date.now;
    this.records = new Map();
    this.stats = { issued: 0, resumed: 0, missed: 0, invalid: 0, expired: 0, evicted: 0 };
  }

  issue(connection, options = {}) {
    const now = this.clock();
    this.prune(now);
    const id = randomBytes(18).toString('base64url');
    const expiresAt = now + this.ttlMs;
    const record = {
      id,
      connectionId: String(options.connectionId || connection?.id?.() || ''),
      protocolVersion: finite(options.protocolVersion ?? connection?.meta?.protocolVersion, 1),
      capabilities: normalizeStrings(options.capabilities ?? connection?.meta?.capabilities),
      rooms: normalizeStrings(options.rooms ?? connection?.rooms),
      lastClientSequence: finite(options.lastClientSequence, 0),
      lastServerSequence: finite(options.lastServerSequence, 0),
      operationIds: normalizeStrings(options.operationIds).slice(0, 512),
      identityHash: options.identityHash == null ? null : String(options.identityHash),
      tenantId: options.tenantId == null ? null : String(options.tenantId),
      createdAt: now,
      updatedAt: now,
      expiresAt,
    };
    this.records.set(id, record);
    this.stats.issued++;
    this._enforceBound();
    return { token: this._sign(id, expiresAt), expiresAt, record: clone(record) };
  }

  refresh(token, patch = {}) {
    const resolved = this.resolve(token);
    if (!resolved.ok) return resolved;
    const record = this.records.get(resolved.record.id);
    record.protocolVersion = finite(patch.protocolVersion, record.protocolVersion);
    record.capabilities = patch.capabilities === undefined ? record.capabilities : normalizeStrings(patch.capabilities);
    record.rooms = patch.rooms === undefined ? record.rooms : normalizeStrings(patch.rooms);
    record.lastClientSequence = finite(patch.lastClientSequence, record.lastClientSequence);
    record.lastServerSequence = finite(patch.lastServerSequence, record.lastServerSequence);
    record.operationIds = patch.operationIds === undefined ? record.operationIds : normalizeStrings(patch.operationIds).slice(0, 512);
    record.updatedAt = this.clock();
    record.expiresAt = record.updatedAt + this.ttlMs;
    this.records.delete(record.id);
    this.records.set(record.id, record);
    return { ok: true, token: this._sign(record.id, record.expiresAt), record: clone(record) };
  }

  resolve(token) {
    const decoded = this._verify(token);
    if (!decoded.ok) {
      this.stats.invalid++;
      return decoded;
    }
    const record = this.records.get(decoded.id);
    if (!record) {
      this.stats.missed++;
      return { ok: false, reason: 'not_found', rehydrate: true };
    }
    if (record.expiresAt <= this.clock()) {
      this.records.delete(record.id);
      this.stats.expired++;
      return { ok: false, reason: 'expired', rehydrate: true };
    }
    this.stats.resumed++;
    return { ok: true, record: clone(record) };
  }

  remove(token) {
    const decoded = this._verify(token);
    return decoded.ok ? this.records.delete(decoded.id) : false;
  }

  prune(now = this.clock()) {
    // The Map is maintained in expiry order because refresh() moves renewed
    // records to the tail. Stop at the first live token to keep reconnect
    // admission O(1) in the common case.
    for (const [id, record] of this.records) {
      if (record.expiresAt > now) break;
      this.records.delete(id);
      this.stats.expired++;
    }
    this._enforceBound();
    return this.records.size;
  }

  snapshot() {
    return Object.freeze({
      entries: this.records.size,
      maxEntries: this.maxEntries,
      ttlMs: this.ttlMs,
      stats: Object.freeze({ ...this.stats }),
    });
  }

  close() {
    this.records.clear();
  }

  _sign(id, expiresAt) {
    const body = `${id}.${Number(expiresAt)}`;
    const signature = createHmac('sha256', this.secret).update(body).digest('base64url');
    return `${body}.${signature}`;
  }

  _verify(token) {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return { ok: false, reason: 'malformed', rehydrate: true };
    const [id, expiresRaw, signature] = parts;
    const expiresAt = Number(expiresRaw);
    if (!id || !Number.isFinite(expiresAt) || expiresAt <= this.clock()) return { ok: false, reason: 'expired', rehydrate: true };
    const body = `${id}.${expiresAt}`;
    const expected = createHmac('sha256', this.secret).update(body).digest('base64url');
    if (!safeEqual(expected, signature)) return { ok: false, reason: 'signature', rehydrate: true };
    return { ok: true, id, expiresAt };
  }

  _enforceBound() {
    while (this.records.size > this.maxEntries) {
      const oldest = this.records.keys().next().value;
      if (oldest === undefined) break;
      this.records.delete(oldest);
      this.stats.evicted++;
    }
  }
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  return a.length === b.length && timingSafeEqual(a, b);
}

function normalizeStrings(value) {
  const source = value instanceof Set ? Array.from(value) : Array.isArray(value) ? value : value == null ? [] : [value];
  return Array.from(new Set(source.map((entry) => String(entry || '').trim()).filter(Boolean))).sort();
}

function finite(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function integer(value, fallback, minimum) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum ? number : fallback;
}

function clone(record) {
  return Object.freeze({
    ...record,
    capabilities: Object.freeze(record.capabilities.slice()),
    rooms: Object.freeze(record.rooms.slice()),
    operationIds: Object.freeze(record.operationIds.slice()),
  });
}

export default LiveResumeRegistry;
