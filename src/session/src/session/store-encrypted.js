'use strict';

// src/session/store-encrypted.js
// Purpose-bound at-rest encryption decorator that never downgrades atomic guarantees.

import { CryptoStrategy } from './crypto.js';
import { normalizeRecord } from './store-contract.js';
import { defineStoreCapabilities, storeCapabilities } from './store-capabilities.js';
import { SessionConfigurationError, SessionRecordCorruptionError } from './errors.js';

const ENCRYPTED_MARKER = '__rawnodeEncryptedSessionData';

export class EncryptedStore {
  constructor(store, cryptoOrOptions, maybeOptions = {}) {
    if (!store) throw new TypeError('EncryptedStore: inner store is required');
    const supplied = cryptoOrOptions && typeof cryptoOrOptions === 'object'
      ? cryptoOrOptions
      : Object.create(null);
    const options = {
      ...(cryptoOrOptions instanceof CryptoStrategy ? Object.create(null) : supplied),
      ...(maybeOptions || {}),
    };
    this.store = store;
    this.crypto = cryptoOrOptions instanceof CryptoStrategy
      ? cryptoOrOptions
      : new CryptoStrategy(
          supplied.secret || supplied.secrets || supplied.keys || cryptoOrOptions,
          options,
        );
    this.options = options;
    this.name = `encrypted:${store.name || store.constructor?.name || 'store'}`;
    this.writeVersion = Number(options.writeVersion || 3);
    this.audience = options.audience || this.name;
    this.corruptionPolicy = options.corruptionPolicy || 'throw';
    this.ownsStore = options.owned !== false;
    defineStoreCapabilities(this, { ...storeCapabilities(store), encryptionAtRest: true, ownsClient: this.ownsStore });
  }

  static wrap(store, cryptoOrOptions, options = {}) { return new EncryptedStore(store, cryptoOrOptions, options); }

  _wrapData(data) {
    return {
      [ENCRYPTED_MARKER]: 1,
      payload: this.crypto.encrypt(data, {
        version: this.writeVersion,
        purpose: 'session-store',
        audience: this.audience,
      }),
    };
  }

  _unwrapData(data) {
    if (!(data && typeof data === 'object' && data[ENCRYPTED_MARKER] === 1 && data.payload)) return data;
    const result = this.crypto.decrypt(data.payload, { purpose: 'session-store', audience: this.audience });
    if (result.reason == null) return result.data;
    if (this.corruptionPolicy === 'miss') return null;
    throw new SessionRecordCorruptionError('Encrypted session store payload failed authentication.', {
      store: this.name,
      details: { reason: result.reason },
    });
  }

  async get(id) { return this._unwrapData(await this.store.get(id)); }
  async getWithMeta(id) {
    if (typeof this.store.getWithMeta === 'function') {
      const record = await this.store.getWithMeta(id);
      if (!record) return null;
      record.data = this._unwrapData(record.data);
      if (record.data == null && this.corruptionPolicy === 'miss') return null;
      return record;
    }
    const data = await this.get(id);
    return data == null ? null : normalizeRecord(data);
  }
  async set(id, data, ttlMs, options = {}) { return this.store.set(id, this._wrapData(data), ttlMs, options); }
  async compareAndSwap(id, data, ttlMs, expectedVersion, options = {}) {
    if (typeof this.store.compareAndSwap !== 'function') {
      throw new SessionConfigurationError('EncryptedStore cannot provide CAS because its inner store does not implement compareAndSwap().', { code: 'SESSION_ENCRYPTED_STORE_CAS_UNAVAILABLE' });
    }
    return this.store.compareAndSwap(id, this._wrapData(data), ttlMs, expectedVersion, options);
  }
  async rotate(oldId, newId, data, ttlMs, options = {}) {
    if (typeof this.store.rotate !== 'function') {
      const created = await this.compareAndSwap(newId, data, ttlMs, 0, options);
      if (created?.conflict) return created;
      if (oldId && oldId !== newId) await this.destroy(oldId);
      return { ...created, id: newId, oldId, rotated: true, atomic: false };
    }
    return this.store.rotate(oldId, newId, this._wrapData(data), ttlMs, options);
  }
  async touch(id, ttlMs) { return this.store.touch?.(id, ttlMs); }
  async destroy(id) { return this.store.destroy(id); }
  async has(id) { return this.store.has ? this.store.has(id) : !!(await this.get(id)); }
  async ttl(id) { return this.store.ttl?.(id) ?? null; }
  withLock(id, callback, options = {}) { return this.store.withLock ? this.store.withLock(id, callback, options) : callback(); }
  stats() { return { ...(this.store.stats?.() || {}), encrypted: true }; }
  async health() { return { ...(await this.store.health?.() || { ok: true }), driver: this.name, encrypted: true }; }
  async close() { if (this.ownsStore) return this.store.close?.(); }
}

export default EncryptedStore;
