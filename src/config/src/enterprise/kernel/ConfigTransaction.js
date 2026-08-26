'use strict';

import { deleteImmutable, diffValues, mergeImmutable, setImmutable } from '../internal/primitives.js';
import { ConfigLifecycleError } from '../errors/ConfigError.js';

export class ConfigTransaction {
  constructor(kernel, options = {}) {
    this.kernel = kernel;
    this.options = { ...options };
    this.namespace = options.namespace || '';
    this.base = kernel.current();
    this.candidate = this.base;
    this.operations = [];
    this.state = 'open';
  }

  path(path) { const value = String(path || ''); return this.namespace && value ? `${this.namespace}.${value}` : this.namespace || value; }
  assertOpen() { if (this.state !== 'open') throw new ConfigLifecycleError(`Transaction is ${this.state}`, { code: 'CONFIG_TRANSACTION_CLOSED' }); }

  set(path, value) { this.assertOpen(); const full = this.path(path); this.candidate = setImmutable(this.candidate, full, value); this.operations.push({ op: 'set', path: full, value }); return this; }
  merge(value, path = '') { this.assertOpen(); const full = this.path(path); this.candidate = full ? setImmutable(this.candidate, full, mergeImmutable(this.kernel.getFrom(this.candidate, full, {}), value)) : mergeImmutable(this.candidate, value); this.operations.push({ op: 'merge', path: full, value }); return this; }
  delete(path) { this.assertOpen(); const full = this.path(path); this.candidate = deleteImmutable(this.candidate, full); this.operations.push({ op: 'delete', path: full }); return this; }
  del(path) { return this.delete(path); }
  get(path, fallback) { return this.kernel.getFrom(this.candidate, this.path(path), fallback); }
  has(path) { return this.kernel.hasFrom(this.candidate, this.path(path)); }
  diff(options = {}) { return diffValues(this.base, this.candidate, options); }
  dryRun() {
    const diff = this.diff();
    return Object.freeze({
      ok: true,
      operations: Object.freeze(this.operations.slice()),
      diff: Object.freeze(diff),
      changedPaths: Object.freeze(diff.map((change) => change.path)),
      candidate: this.candidate,
    });
  }

  async commit(options = {}) {
    this.assertOpen();
    try {
      const result = await this.kernel.commit(this.candidate, { ...this.options, ...options, source: options.source || 'transaction', operations: this.operations.slice(), clone: false });
      this.state = 'committed';
      return result;
    } catch (error) { this.state = 'rejected'; throw error; }
  }

  rollback() { this.assertOpen(); this.candidate = this.base; this.operations.length = 0; this.state = 'rolledBack'; return this; }
}

export default ConfigTransaction;
