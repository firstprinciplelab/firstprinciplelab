'use strict';

import { cloneBounded, getPath, setPath } from '../shared/safe.js';

export class LiveReactiveAdapter {
  constructor(options = {}) {
    this.capabilities = options.capabilities || null;
    this.graph = options.graph || null;
    this.lifecycle = options.lifecycle || null;
    this.diagnostics = options.diagnostics || null;
    this.records = new Map();
    this.module = options.module || null;
    this.closed = false;
  }

  async runtime() {
    if (this.module) return this.module;
    this.module = this.capabilities
      ? await this.capabilities.load('reactivity')
      : await import('#reactivity');
    return this.module;
  }

  async attach(componentOrId, options = {}) {
    const record = typeof componentOrId === 'string' ? this.graph?.get?.(componentOrId) : this.graph?.resolve?.(componentOrId);
    const componentId = record?.id || String(componentOrId || 'global');
    if (this.records.has(componentId)) return this.records.get(componentId);
    const reactive = await this.runtime();
    const source = options.local ?? readLocalSeed(record?.root) ?? Object.create(null);
    const localSignal = reactive.signal(cloneBounded(source, { maxBytes: options.maxBytes || 512 * 1024 }));
    const serverSignal = reactive.signal(cloneBounded(options.server ?? Object.create(null), { maxBytes: options.maxBytes || 512 * 1024 }));
    const optimisticSignal = reactive.signal(Object.create(null));
    const disposers = new Set();
    const state = Object.freeze({
      componentId,
      server: serverSignal,
      local: localSignal,
      optimistic: optimisticSignal,
      get(path, fallback) { return getPath(localSignal(), path, fallback); },
      set(path, value) {
        const next = cloneBounded(localSignal(), { maxBytes: options.maxBytes || 512 * 1024 });
        setPath(next, path, cloneBounded(value, { maxBytes: options.maxBytes || 512 * 1024 }));
        localSignal(next);
        return value;
      },
      replace(value) { const next = cloneBounded(value, { maxBytes: options.maxBytes || 512 * 1024 }); localSignal(next); return next; },
      projectServer(value) { const next = cloneBounded(value, { maxBytes: options.maxBytes || 512 * 1024 }); serverSignal(next); return next; },
      computed(fn) { return reactive.computed(() => fn(state)); },
      effect(fn, effectOptions = {}) { const stop = reactive.effect(() => fn(state), effectOptions); disposers.add(stop); return () => { disposers.delete(stop); stop?.(); }; },
      batch(fn) { return reactive.batch(fn); },
      untrack(fn) { return reactive.untrack?.(fn) ?? fn(); },
      dispose() { for (const dispose of Array.from(disposers)) { try { dispose?.(); } catch {} } disposers.clear(); },
    });
    this.records.set(componentId, state);
    record?.scope?.use?.(() => this.detach(componentId));
    await this.lifecycle?.emit?.('reactive:attached', { componentId });
    this.diagnostics?.inc?.('reactive_components_total');
    return state;
  }

  get(componentOrId) {
    const id = typeof componentOrId === 'string' ? componentOrId : this.graph?.resolve?.(componentOrId)?.id;
    return id ? this.records.get(id) || null : null;
  }

  async localState(componentOrId) {
    const state = this.get(componentOrId) || await this.attach(componentOrId);
    return state.local();
  }

  async setLocalState(componentOrId, path, value) {
    const state = this.get(componentOrId) || await this.attach(componentOrId);
    return state.set(path, value);
  }

  project(componentOrId, serverState) {
    const state = this.get(componentOrId);
    return state?.projectServer?.(serverState) ?? null;
  }

  detach(componentOrId) {
    const id = typeof componentOrId === 'string' ? componentOrId : this.graph?.resolve?.(componentOrId)?.id;
    const state = id ? this.records.get(id) : null;
    if (!state) return false;
    state.dispose();
    this.records.delete(id);
    void this.lifecycle?.emit?.('reactive:detached', { componentId: id });
    return true;
  }

  snapshot() {
    return Array.from(this.records, ([componentId, state]) => ({
      componentId,
      local: cloneBounded(state.local(), { maxBytes: 512 * 1024 }),
      server: cloneBounded(state.server(), { maxBytes: 512 * 1024 }),
      optimistic: cloneBounded(state.optimistic(), { maxBytes: 512 * 1024 }),
    }));
  }

  close() { this.closed = true; for (const id of Array.from(this.records.keys())) this.detach(id); }
}

function readLocalSeed(root) {
  const value = root?.getAttribute?.('data-rn-live-local');
  if (!value) return null;
  try { return JSON.parse(value); } catch { return null; }
}

export default LiveReactiveAdapter;
