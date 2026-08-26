'use strict';

import { LiveViewError } from './LiveViewError.js';
import { normalizeLiveViewFormat } from './LiveViewDescriptor.js';

export class LiveViewFormatRegistry {
  constructor(options = {}) {
    this.production = options.production === true;
    this.duplicatePolicy = normalizeDuplicatePolicy(options.duplicatePolicy || (this.production ? 'error' : 'replace'));
    this.allowUnregister = options.allowUnregister === true && !this.production;
    this.adapters = new Map();
    this.aliases = new Map();
    this.metadata = new Map();
    this.frozen = false;
    this.createdAt = Date.now();
  }

  register(name, adapter, options = {}) {
    this._assertMutable('register');
    const format = normalizeLiveViewFormat(name);
    assertAdapter(adapter, format);

    if (this.adapters.has(format)) {
      const policy = normalizeDuplicatePolicy(options.duplicatePolicy || this.duplicatePolicy);
      if (policy === 'ignore') return this;
      if (policy === 'error') {
        throw new LiveViewError(`RawNode Live view format is already registered: ${format}.`, {
          code: 'LIVE_VIEW_FORMAT_DUPLICATE',
          status: 409,
          details: { format },
        });
      }
    }

    this.adapters.set(format, adapter);
    this.metadata.set(format, Object.freeze({
      format,
      name: String(options.name || adapter.name || adapter.constructor?.name || format),
      description: options.description ? String(options.description) : null,
      extension: options.extension ? String(options.extension) : null,
      canonical: options.canonical !== false,
    }));

    for (const alias of options.aliases || adapter.aliases || []) this.alias(alias, format);
    return this;
  }

  alias(alias, target) {
    this._assertMutable('alias');
    const key = String(alias ?? '').trim().toLowerCase();
    if (!key) throw new LiveViewError('Live view format alias cannot be empty.', { code: 'LIVE_VIEW_DESCRIPTOR_INVALID', status: 422 });
    const resolved = normalizeLiveViewFormat(target);
    if (!this.adapters.has(resolved)) {
      throw new LiveViewError(`Cannot alias an unregistered Live view format: ${resolved}.`, {
        code: 'LIVE_VIEW_FORMAT_UNKNOWN',
        status: 422,
        details: { alias: key, target: resolved },
      });
    }
    this.aliases.set(key, resolved);
    return this;
  }

  unregister(name) {
    this._assertMutable('unregister');
    if (!this.allowUnregister) {
      throw new LiveViewError('RawNode Live view format unregistration is disabled.', {
        code: 'LIVE_VIEW_FORMAT_FROZEN',
        status: 409,
      });
    }
    const format = this._resolveName(name);
    const removed = this.adapters.delete(format);
    this.metadata.delete(format);
    for (const [alias, target] of this.aliases) if (target === format) this.aliases.delete(alias);
    return removed;
  }

  has(name) {
    try { return this.adapters.has(this._resolveName(name)); }
    catch { return false; }
  }

  resolve(name) {
    const format = this._resolveName(name);
    const adapter = this.adapters.get(format);
    if (!adapter) {
      throw new LiveViewError(`No RawNode Live view adapter is registered for format: ${format}.`, {
        code: 'LIVE_VIEW_FORMAT_UNKNOWN',
        status: 422,
        details: { format },
      });
    }
    return adapter;
  }

  inspect(name) {
    const format = this._resolveName(name);
    return this.metadata.get(format) || null;
  }

  list() {
    return Array.from(this.metadata.values()).map((entry) => ({ ...entry }));
  }

  freeze() {
    this.frozen = true;
    return this;
  }

  snapshot() {
    return Object.freeze({
      frozen: this.frozen,
      production: this.production,
      duplicatePolicy: this.duplicatePolicy,
      allowUnregister: this.allowUnregister,
      formats: this.list(),
      aliases: Object.fromEntries(this.aliases),
      uptimeMs: Date.now() - this.createdAt,
    });
  }

  _resolveName(name) {
    const raw = String(name ?? '').trim().toLowerCase();
    if (this.aliases.has(raw)) return this.aliases.get(raw);
    return normalizeLiveViewFormat(raw);
  }

  _assertMutable(operation) {
    if (!this.frozen) return;
    throw new LiveViewError(`RawNode Live view format registry is frozen; cannot ${operation}.`, {
      code: 'LIVE_VIEW_FORMAT_FROZEN',
      status: 409,
      details: { operation },
    });
  }
}

function assertAdapter(adapter, format) {
  if (!adapter || typeof adapter !== 'object' || typeof adapter.render !== 'function') {
    throw new LiveViewError(`Live view adapter for ${format} must expose async render(context).`, {
      code: 'LIVE_VIEW_DESCRIPTOR_INVALID',
      status: 422,
      details: { format },
    });
  }
}

function normalizeDuplicatePolicy(value) {
  const policy = String(value || 'error').trim().toLowerCase();
  return ['error', 'replace', 'ignore'].includes(policy) ? policy : 'error';
}

export default LiveViewFormatRegistry;
