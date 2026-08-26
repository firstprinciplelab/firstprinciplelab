'use strict';

import { SecretBuffer } from './SecretBuffer.js';
import { hashError } from '../errors/HashError.js';
import { toOwnedBuffer, zeroize } from '../enc/Encoding.js';

const KEY_ID = /^[A-Za-z0-9._-]{1,64}$/;
const SOURCE_TYPES = new Set(['string', 'bytes']);

function sourceTypeOf(value, explicit) {
  if (explicit != null) {
    const normalized = String(explicit).toLowerCase();
    if (!SOURCE_TYPES.has(normalized)) throw hashError('HashConfigurationError', `Invalid pepper source type: ${explicit}`);
    return normalized;
  }
  return typeof value === 'string' ? 'string' : 'bytes';
}

function normalizeEntry(entry, index) {
  if (entry == null) return null;
  if (typeof entry === 'string' || Buffer.isBuffer(entry) || entry instanceof ArrayBuffer || ArrayBuffer.isView(entry)) {
    return {
      id: index === 0 ? 'legacy' : `legacy-${index}`,
      secret: entry,
      primary: index === 0,
      sourceType: sourceTypeOf(entry),
      createdAt: null,
    };
  }
  if (typeof entry !== 'object') throw hashError('HashConfigurationError', 'Pepper key entries must be objects or secret values');
  const id = String(entry.id || (index === 0 ? 'legacy' : `legacy-${index}`));
  if (!KEY_ID.test(id)) throw hashError('HashConfigurationError', `Invalid pepper key id: ${id}`);
  if (entry.secret == null) throw hashError('HashConfigurationError', `Pepper key ${id} has no secret`);
  return {
    id,
    secret: entry.secret,
    primary: entry.primary === true,
    sourceType: sourceTypeOf(entry.secret, entry.sourceType),
    createdAt: entry.createdAt || null,
  };
}

export class PepperKeyring {
  constructor(options = {}) {
    this._keys = new Map();
    this._primaryId = null;
    this._resolver = typeof options.resolver === 'function'
      ? { resolve: options.resolver }
      : options.resolver && typeof options.resolver.resolve === 'function'
        ? options.resolver
        : null;
    this.maxLegacyCandidates = Math.max(1, Math.min(16, Number(options.maxLegacyCandidates) || 3));

    if (Array.isArray(options.keys)) this.configure(options.keys, { primaryId: options.primaryId });
    else if (options.pepper != null) this.setPepper(options.pepper, options.pepperId || 'legacy');
  }

  configure(entries = [], options = {}) {
    const normalized = entries.map(normalizeEntry).filter(Boolean);
    const next = new Map();
    let primaryId = options.primaryId || null;

    for (const entry of normalized) {
      if (next.has(entry.id)) throw hashError('HashConfigurationError', `Duplicate pepper key id: ${entry.id}`);
      next.set(entry.id, {
        secret: new SecretBuffer(entry.secret, { label: `pepper:${entry.id}` }),
        sourceType: entry.sourceType,
        createdAt: entry.createdAt,
      });
      if (entry.primary) {
        if (primaryId && primaryId !== entry.id) throw hashError('HashConfigurationError', 'Multiple primary pepper keys were configured');
        primaryId = entry.id;
      }
    }

    if (!primaryId && normalized.length > 0) primaryId = normalized[0].id;
    if (primaryId && !next.has(primaryId)) throw hashError('HashConfigurationError', `Primary pepper key does not exist: ${primaryId}`);

    this.disposeLocalKeys();
    this._keys = next;
    this._primaryId = primaryId;
    return this;
  }

  setPepper(secret, id = 'legacy', options = {}) {
    if (secret == null) {
      this.disposeLocalKeys();
      this._keys = new Map();
      this._primaryId = null;
      return this;
    }
    if (!KEY_ID.test(String(id))) throw hashError('HashConfigurationError', `Invalid pepper key id: ${id}`);
    return this.configure([{
      id: String(id),
      secret,
      sourceType: options.sourceType,
      primary: true,
    }]);
  }

  rotate(entry, options = {}) {
    const normalized = normalizeEntry({ ...entry, primary: true }, 0);
    const entries = [{
      id: normalized.id,
      secret: normalized.secret,
      sourceType: normalized.sourceType,
      primary: true,
      createdAt: normalized.createdAt,
    }];
    for (const [id, current] of this._keys) {
      if (id !== normalized.id) {
        entries.push({
          id,
          secret: current.secret.copy(),
          sourceType: current.sourceType,
          primary: false,
          createdAt: current.createdAt,
        });
      }
    }
    try {
      this.configure(entries, { primaryId: normalized.id });
    } finally {
      for (let index = 1; index < entries.length; index++) zeroize(entries[index].secret);
    }
    if (options.keep != null) this.retain(Number(options.keep));
    return this;
  }

  retain(count) {
    const maximum = Math.max(1, Math.trunc(count || 1));
    const ids = this.ids();
    for (let index = maximum; index < ids.length; index++) {
      const id = ids[index];
      this._keys.get(id)?.secret.dispose();
      this._keys.delete(id);
    }
    return this;
  }

  has(id) { return this._keys.has(String(id)); }
  hasPepper() { return this._primaryId != null || this._resolver != null; }
  primaryId() { return this._primaryId; }

  ids() {
    const ids = Array.from(this._keys.keys());
    if (this._primaryId) ids.sort((a, b) => a === this._primaryId ? -1 : b === this._primaryId ? 1 : 0);
    return ids;
  }

  getPepperCopy() {
    return this._primaryId ? this._keys.get(this._primaryId)?.secret.copy() : undefined;
  }

  async resolveForHash(context = {}) {
    if (context.override != null) {
      return this._resolved(context.keyId || 'override', context.override, true, context.sourceType);
    }
    if (this._resolver) {
      let resolved;
      try {
        resolved = await this._resolver.resolve({ ...context, keyId: context.keyId || this._primaryId, purpose: 'hash' });
      } catch (error) {
        throw hashError('PepperResolutionError', 'Pepper resolver failed while selecting the primary key', null, { cause: error });
      }
      if (resolved != null) return this._normalizeResolved(resolved, context.keyId || this._primaryId || 'external');
    }
    if (!this._primaryId) return { id: null, secret: undefined, sourceType: 'bytes', external: false };
    const current = this._keys.get(this._primaryId);
    return { id: this._primaryId, secret: current.secret.copy(), sourceType: current.sourceType, external: false };
  }

  async resolveForVerify(context = {}) {
    if (context.override != null) {
      return [this._resolved(context.keyId || 'override', context.override, true, context.sourceType)];
    }

    if (this._resolver) {
      let resolved;
      try {
        resolved = await this._resolver.resolve({ ...context, purpose: 'verify' });
      } catch (error) {
        throw hashError('PepperResolutionError', 'Pepper resolver failed while selecting verification keys', null, { cause: error });
      }
      if (resolved != null) {
        const list = Array.isArray(resolved) ? resolved : [resolved];
        return list.slice(0, this.maxLegacyCandidates).map((entry) => this._normalizeResolved(entry, context.keyId || 'external'));
      }
    }

    if (context.keyId) {
      const current = this._keys.get(String(context.keyId));
      return current ? [{
        id: String(context.keyId),
        secret: current.secret.copy(),
        sourceType: current.sourceType,
        external: false,
      }] : [];
    }

    const output = [];
    for (const id of this.ids().slice(0, this.maxLegacyCandidates)) {
      const current = this._keys.get(id);
      output.push({ id, secret: current.secret.copy(), sourceType: current.sourceType, external: false });
    }
    if (output.length === 0) output.push({ id: null, secret: undefined, sourceType: 'bytes', external: false });
    return output;
  }

  release(resolved) {
    if (Array.isArray(resolved)) {
      for (const entry of resolved) this.release(entry);
      return;
    }
    if (resolved?.secret) zeroize(resolved.secret);
  }

  status() {
    return Object.freeze({
      configured: this._keys.size > 0 || this._resolver != null,
      primaryId: this._primaryId,
      localKeyIds: Object.freeze(this.ids()),
      localKeyCount: this._keys.size,
      externalResolver: this._resolver != null,
      maxLegacyCandidates: this.maxLegacyCandidates,
    });
  }

  disposeLocalKeys() {
    for (const current of this._keys.values()) current.secret.dispose();
  }

  dispose() {
    this.disposeLocalKeys();
    this._keys.clear();
    this._primaryId = null;
  }

  _resolved(id, secret, external, explicitSourceType) {
    const normalizedId = String(id || 'external');
    if (!KEY_ID.test(normalizedId)) throw hashError('PepperResolutionError', `Invalid pepper key id: ${normalizedId}`);
    return {
      id: normalizedId,
      secret: toOwnedBuffer(secret),
      sourceType: sourceTypeOf(secret, explicitSourceType),
      external,
    };
  }

  _normalizeResolved(resolved, fallbackId) {
    if (resolved == null) return { id: null, secret: undefined, sourceType: 'bytes', external: true };
    if (typeof resolved === 'string' || Buffer.isBuffer(resolved) || resolved instanceof ArrayBuffer || ArrayBuffer.isView(resolved)) {
      return this._resolved(fallbackId || 'external', resolved, true);
    }
    const id = String(resolved.id || fallbackId || 'external');
    if (!KEY_ID.test(id)) throw hashError('PepperResolutionError', `Pepper resolver returned an invalid key id: ${id}`);
    if (resolved.secret == null) throw hashError('PepperResolutionError', `Pepper resolver returned no secret for key ${id}`);
    return this._resolved(id, resolved.secret, true, resolved.sourceType);
  }
}

export default PepperKeyring;
