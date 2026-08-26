
'use strict';

import { signal, computed } from '../libs/reactivity.js';
import { createId } from '../internal/utils.js';
import { ResourceCache } from './ResourceCache.js';

export class Resource {
  constructor(loader, options = {}) {
    if (typeof loader !== 'function') throw new TypeError('Resource loader must be a function.');
    this.id = options.id || createId('resource'); this.key = options.key || this.id; this.loader = loader; this.cache = options.cache || new ResourceCache(options.cacheOptions); this.ttlMs = Number(options.ttlMs) || 0; this.staleMs = Number(options.staleMs) || 0; this.scope = options.scope || null;
    this.data = signal(options.initialValue); this.error = signal(null); this.status = signal(options.initialValue === undefined ? 'idle' : 'success'); this.updatedAt = signal(0); this.generation = 0; this.controller = null; this.closed = false;
    this.isIdle = computed(() => this.status() === 'idle'); this.isLoading = computed(() => this.status() === 'loading'); this.isRefreshing = computed(() => this.status() === 'refreshing'); this.isStale = computed(() => { const entry = this.cache.get(this.key, { allowStale: true }); return !!entry?.staleAt && entry.staleAt <= Date.now(); });
    this.scope?.defer?.(() => this.close(), { type: 'resource' });
  }
  async load(options = {}) {
    if (this.closed) throw new Error('Resource is closed.');
    const cached = this.cache.get(this.key, { allowStale: options.allowStale !== false });
    if (cached && options.force !== true) { this.data.set(cached.value); this.updatedAt.set(cached.updatedAt); this.status.set(cached.staleAt && cached.staleAt <= Date.now() ? 'refreshing' : 'success'); if (this.status() === 'refreshing') void this.load({ ...options, force: true, background: true }).catch(() => {}); return cached.value; }
    const generation = ++this.generation; this.controller?.abort(new Error('Resource load superseded.')); this.controller = new AbortController();
    this.status.set(this.data() === undefined ? 'loading' : 'refreshing'); this.error.set(null);
    try {
      const value = await this.loader({ signal: this.controller.signal, resource: this, previous: this.data(), ...options });
      if (generation !== this.generation || this.controller.signal.aborted) return this.data();
      const entry = this.cache.set(this.key, value, { ttlMs: this.ttlMs, staleMs: this.staleMs }); this.data.set(value); this.updatedAt.set(entry.updatedAt); this.status.set('success'); return value;
    } catch (error) { if (generation !== this.generation || this.controller.signal.aborted) return this.data(); this.error.set(error); this.status.set('error'); throw error; }
  }
  refresh(options = {}) { return this.load({ ...options, force: true }); }
  prefetch(options = {}) { return this.load({ ...options, background: true }); }
  invalidate() { this.cache.delete(this.key); this.status.set('idle'); }
  async mutate(updater, options = {}) { const previous = this.data(); const optimistic = typeof updater === 'function' ? updater(previous) : updater; this.data.set(optimistic); this.cache.set(this.key, optimistic, { ttlMs: this.ttlMs, staleMs: this.staleMs }); try { const committed = options.commit ? await options.commit(optimistic, previous) : optimistic; this.data.set(committed); this.cache.set(this.key, committed, { ttlMs: this.ttlMs, staleMs: this.staleMs }); return committed; } catch (error) { if (options.rollback !== false) { this.data.set(previous); this.cache.set(this.key, previous, { ttlMs: this.ttlMs, staleMs: this.staleMs }); } throw error; } }
  cancel(reason) { this.controller?.abort(reason); }
  dehydrate() { return { id: this.id, key: this.key, value: this.data(), status: this.status(), updatedAt: this.updatedAt() }; }
  hydrate(state) { if (!state || state.key !== this.key) return false; this.data.set(state.value); this.status.set(state.status || 'success'); this.updatedAt.set(state.updatedAt || Date.now()); this.cache.set(this.key, state.value, { ttlMs: this.ttlMs, staleMs: this.staleMs }); return true; }
  close() { if (this.closed) return; this.closed = true; this.cancel(new Error('Resource closed.')); }
}
export function createResource(loader, options) { return new Resource(loader, options); }
