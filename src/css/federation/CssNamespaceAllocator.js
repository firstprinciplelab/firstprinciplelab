'use strict';
import { deepFreeze } from '../intelligence/support.js';
export class CssNamespaceAllocator {
  constructor(options = {}) { this.maxNamespaces = Math.max(1, Number(options.maxNamespaces || 10_000)); this.namespaces = new Map(); }
  allocate(namespace, owner, options = {}) { const key = String(namespace || '').trim(); const subject = String(owner || '').trim(); if (!key || !subject) throw new TypeError('CSS namespace and owner are required.'); const existing = this.namespaces.get(key); if (existing && existing.owner !== subject && options.replace !== true) throw Object.assign(new Error(`CSS namespace '${key}' is already owned by '${existing.owner}'.`), { code: 'CSS_FEDERATION_NAMESPACE_CONFLICT', details: { namespace: key, existing: existing.owner, requested: subject } }); if (!existing && this.namespaces.size >= this.maxNamespaces) throw Object.assign(new RangeError('CSS namespace limit exceeded.'), { code: 'CSS_FEDERATION_NAMESPACE_LIMIT' }); const record = Object.freeze({ namespace: key, owner: subject, allocatedAt: existing?.allocatedAt || new Date().toISOString(), metadata: Object.freeze({ ...(existing?.metadata || {}), ...(options.metadata || {}) }) }); this.namespaces.set(key, record); return record; }
  release(namespace, owner = null) { const existing = this.namespaces.get(String(namespace)); if (!existing || owner && existing.owner !== String(owner)) return false; return this.namespaces.delete(String(namespace)); }
  snapshot() { return deepFreeze({ count: this.namespaces.size, namespaces: [...this.namespaces.values()] }); }
}
export default CssNamespaceAllocator;
