'use strict';

import { EditorRepository } from '../storage/EditorRepository.js';

function clone(value) {
  const out = typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value));
  if (value && value.__editorInternal && out && typeof out === 'object') {
    Object.defineProperty(out, '__editorInternal', { enumerable: false, value: { ...value.__editorInternal, recentOperationIds: [...(value.__editorInternal.recentOperationIds || [])] } });
  }
  return out;
}

function key(id, options = {}) {
  return `${options.tenantId ?? options.context?.tenantId ?? '_'}:${options.workspaceId ?? options.context?.workspaceId ?? '_'}:${id}`;
}

export class MemoryEditorRepository extends EditorRepository {
  constructor(options = {}) {
    super();
    this.documents = new Map();
    this.latencyMs = Math.max(0, Number(options.latencyMs) || 0);
    this.supportsTransactions = false;
  }

  async _delay() {
    if (this.latencyMs) await new Promise((resolve) => setTimeout(resolve, this.latencyMs));
  }

  async find(id, options = {}) {
    await this._delay();
    const value = this.documents.get(key(id, options));
    return value ? clone(value) : null;
  }

  async create(document, options = {}) {
    await this._delay();
    const documentKey = key(document.id, options);
    if (this.documents.has(documentKey)) {
      if (options.returnExisting !== false) return clone(this.documents.get(documentKey));
      const error = new Error('duplicate key');
      error.code = 11000;
      throw error;
    }
    this.documents.set(documentKey, clone(document));
    return clone(document);
  }

  async save(document, options = {}) {
    await this._delay();
    this.documents.set(key(document.id, options), clone(document));
    return clone(document);
  }

  async compareAndSwap(document, expectedVersion, options = {}) {
    await this._delay();
    const documentKey = key(document.id, options);
    const current = this.documents.get(documentKey);
    if (!current || Number(current.version) !== Number(expectedVersion)) return null;
    const next = clone(document);
    const recent = Array.isArray(current.__editorInternal?.recentOperationIds)
      ? current.__editorInternal.recentOperationIds.slice()
      : [];
    if (options.operationId) recent.push(String(options.operationId));
    Object.defineProperty(next, '__editorInternal', {
      enumerable: false,
      value: { recentOperationIds: recent.slice(-Math.max(8, Number(options.recentOperationIds) || 128)) },
    });
    this.documents.set(documentKey, next);
    return clone(next);
  }

  async delete(id, options = {}) {
    await this._delay();
    return this.documents.delete(key(id, options));
  }

  async list(options = {}) {
    await this._delay();
    const tenant = options.tenantId ?? options.context?.tenantId;
    const workspace = options.workspaceId ?? options.context?.workspaceId;
    const prefix = `${tenant ?? '_'}:${workspace ?? '_'}:`;
    const limit = Math.max(1, Math.min(10_000, Number(options.limit) || 100));
    const values = [];
    for (const [documentKey, document] of this.documents) {
      if (!documentKey.startsWith(prefix)) continue;
      if (options.status && document.status !== options.status) continue;
      values.push(clone(document));
    }
    values.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    return values.slice(0, limit);
  }

  async withTransaction(callback) {
    // The unit of work supplies its own keyed lock; this flag communicates that
    // this repository does not provide cross-process transactions.
    return callback({ session: null, atomic: false });
  }

  async health() {
    return { ok: true, driver: 'memory', documents: this.documents.size };
  }
}
