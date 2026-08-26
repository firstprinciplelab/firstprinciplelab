'use strict';

import { cloneBounded, deletePath, getPath, setPath } from '../shared/safe.js';

export class LiveFormController {
  constructor(options = {}) {
    this.engine = options.engine || null;
    this.graph = options.graph || null;
    this.lifecycle = options.lifecycle || null;
    this.diagnostics = options.diagnostics || null;
    this.forms = new Map();
  }

  register(name, options = {}) {
    const id = formId(options.componentId, name);
    if (this.forms.has(id)) return this.forms.get(id);
    const initial = cloneBounded(options.values || Object.create(null), { maxBytes: options.maxBytes || 512 * 1024 });
    const record = {
      id, name: String(name), componentId: options.componentId || null,
      values: initial, initial: cloneBounded(initial), errors: Object.create(null),
      dirty: new Set(), touched: new Set(), pending: new Set(),
      allowed: options.allowed ? new Set(options.allowed.map(String)) : null,
      revision: options.revision ?? null, operationId: null, controller: null,
      syncMode: options.syncMode || 'submit', debounceMs: Number(options.debounceMs) || 250,
      timers: new Map(), createdAt: Date.now(), updatedAt: Date.now(),
    };
    this.forms.set(id, record);
    return this.api(record);
  }

  api(record) {
    return Object.freeze({
      id: record.id,
      get: (path, fallback) => getPath(record.values, path, fallback),
      set: (path, value, options) => this.set(record.id, path, value, options),
      touch: (path) => { record.touched.add(String(path)); return true; },
      error: (path) => getPath(record.errors, path, null),
      setErrors: (errors) => this.setErrors(record.id, errors),
      clearErrors: (path) => this.clearErrors(record.id, path),
      reset: (path) => this.reset(record.id, path),
      submit: (action, options) => this.submit(record.id, action, options),
      cancel: () => this.cancel(record.id),
      snapshot: () => publicRecord(record),
    });
  }

  get(idOrName, componentId = null) { return this.forms.get(this.forms.has(String(idOrName)) ? String(idOrName) : formId(componentId, idOrName)) || null; }

  set(idOrName, path, value, options = {}) {
    const record = this.get(idOrName, options.componentId);
    if (!record) throw Object.assign(new Error('Live form is not registered.'), { code: 'LIVE_FORM_UNKNOWN' });
    const key = String(path);
    if (record.allowed && !record.allowed.has(key)) throw Object.assign(new Error(`Form field is not synchronized: ${key}`), { code: 'LIVE_FORM_FIELD_DENIED' });
    setPath(record.values, key, cloneBounded(value, { maxBytes: options.maxBytes || 256 * 1024 }));
    const initial = getPath(record.initial, key);
    if (deepEqual(initial, value)) record.dirty.delete(key); else record.dirty.add(key);
    if (options.touch !== false) record.touched.add(key);
    record.updatedAt = Date.now();
    if (record.syncMode === 'live' || options.sync === true) void this.sync(record, key, options);
    else if (record.syncMode === 'debounce') {
      clearTimeout(record.timers.get(key));
      record.timers.set(key, setTimeout(() => { record.timers.delete(key); void this.sync(record, key, options); }, record.debounceMs));
    }
    return value;
  }

  async sync(record, path, options = {}) {
    record.pending.add(path);
    try {
      const component = record.componentId ? this.graph?.get?.(record.componentId)?.root : options.component;
      return await this.engine?.call?.(component, options.action || 'syncInput', [path, getPath(record.values, path)], { silent: true });
    } finally { record.pending.delete(path); }
  }

  setErrors(idOrName, errors, componentId = null) { const record = this.get(idOrName, componentId); if (!record) return false; record.errors = cloneBounded(errors || Object.create(null), { maxBytes: 256 * 1024 }); return true; }
  clearErrors(idOrName, path = null, componentId = null) { const record = this.get(idOrName, componentId); if (!record) return false; if (path == null) record.errors = Object.create(null); else deletePath(record.errors, path); return true; }

  reset(idOrName, path = null, componentId = null) {
    const record = this.get(idOrName, componentId);
    if (!record) return false;
    if (path == null) { record.values = cloneBounded(record.initial); record.dirty.clear(); record.touched.clear(); record.errors = Object.create(null); }
    else { setPath(record.values, path, cloneBounded(getPath(record.initial, path))); record.dirty.delete(String(path)); record.touched.delete(String(path)); deletePath(record.errors, path); }
    return true;
  }

  async submit(idOrName, action = 'submit', options = {}) {
    const record = this.get(idOrName, options.componentId);
    if (!record) throw Object.assign(new Error('Live form is not registered.'), { code: 'LIVE_FORM_UNKNOWN' });
    if (record.controller) record.controller.abort('superseded-submit');
    record.controller = new AbortController();
    record.operationId = options.operationId || null;
    record.pending.add('$submit');
    this.diagnostics?.inc?.('form_submit_total');
    await this.lifecycle?.emit?.('form:submit:before', { formId: record.id, componentId: record.componentId });
    try {
      const component = record.componentId ? this.graph?.get?.(record.componentId)?.root : options.component;
      const result = await this.engine?.call?.(component, action, [cloneBounded(record.values)], { ...options, signal: record.controller.signal });
      if (result?.errors) this.setErrors(record.id, result.errors);
      if (result?.data || result?.values) this.settle(record.id, result.data || result.values, result.revision);
      await this.lifecycle?.emit?.('form:submit:after', { formId: record.id, ok: true });
      return result;
    } catch (error) {
      if (error?.errors) this.setErrors(record.id, error.errors);
      await this.lifecycle?.emit?.('form:submit:after', { formId: record.id, ok: false, error: error?.message || String(error) });
      throw error;
    } finally { record.pending.delete('$submit'); record.controller = null; }
  }

  settle(idOrName, values, revision = null, componentId = null) { const record = this.get(idOrName, componentId); if (!record) return false; record.values = cloneBounded(values || Object.create(null)); record.initial = cloneBounded(record.values); record.dirty.clear(); record.revision = revision ?? record.revision; return true; }
  cancel(idOrName, componentId = null) { const record = this.get(idOrName, componentId); if (!record?.controller) return false; record.controller.abort('form-cancelled'); return true; }
  remove(idOrName, componentId = null) { const record = this.get(idOrName, componentId); if (!record) return false; this.cancel(record.id); for (const timer of record.timers.values()) clearTimeout(timer); return this.forms.delete(record.id); }
  snapshot() { return Array.from(this.forms.values(), publicRecord); }
  close() { for (const id of Array.from(this.forms.keys())) this.remove(id); }
}

function formId(componentId, name) { return `${componentId || 'global'}:${String(name || 'form')}`; }
function publicRecord(record) { return { id: record.id, name: record.name, componentId: record.componentId, values: cloneBounded(record.values), errors: cloneBounded(record.errors), dirty: Array.from(record.dirty), touched: Array.from(record.touched), pending: Array.from(record.pending), revision: record.revision, updatedAt: record.updatedAt }; }
function deepEqual(a, b) { try { return JSON.stringify(a) === JSON.stringify(b); } catch { return Object.is(a, b); } }
export default LiveFormController;
