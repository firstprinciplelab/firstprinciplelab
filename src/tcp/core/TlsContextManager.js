'use strict';
import tls from 'node:tls';

export class TlsContextManager {
  constructor(options = {}) { this.contexts = new Map(); this.defaultContext = options.defaultContext || null; for (const [name, value] of Object.entries(options.contexts || {})) this.set(name, value); }
  set(servername, options) { const context = options?.context || tls.createSecureContext(options); this.contexts.set(String(servername).toLowerCase(), context); return context; }
  remove(servername) { return this.contexts.delete(String(servername).toLowerCase()); }
  get(servername) { const name = String(servername || '').toLowerCase(); return this.contexts.get(name) || this._wildcard(name) || this.defaultContext; }
  _wildcard(name) { const parts = name.split('.'); if (parts.length < 3) return null; return this.contexts.get(`*.${parts.slice(1).join('.')}`) || null; }
  callback(servername, cb) { try { cb(null, this.get(servername)); } catch (error) { cb(error); } }
  snapshot() { return { names: Array.from(this.contexts.keys()), count: this.contexts.size }; }
}
export default TlsContextManager;
