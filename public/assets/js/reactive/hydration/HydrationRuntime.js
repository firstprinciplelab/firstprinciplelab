
'use strict';

import { EventBus } from '../internal/EventBus.js';
import { HydrationManifest } from './HydrationManifest.js';
import { EventReplayBuffer } from './EventReplayBuffer.js';

export class HydrationRuntime extends EventBus {
  constructor(options = {}) { super({ maxListeners: options.maxListeners || 200, errorHandler: options.onError }); this.runtime = options.runtime || null; this.manifest = options.manifest instanceof HydrationManifest ? options.manifest : HydrationManifest.from(options.manifest || {}); this.root = options.root || globalThis.document || null; this.replay = options.replay || new EventReplayBuffer(options.replayOptions); this.pending = new Map(); this.hydrated = new Set(); this.strictBuildId = options.strictBuildId !== false; }
  async start() { if (!this.root) return this; if (this.strictBuildId && this.runtime?.config?.buildId && this.manifest.buildId && this.runtime.config.buildId !== this.manifest.buildId) throw new Error('Hydration manifest build ID does not match the active runtime.'); this.replay.start(this.root); for (const boundary of this.manifest.boundaries.values()) this.schedule(boundary); return this; }
  schedule(boundaryOrId) { const boundary = typeof boundaryOrId === 'string' ? this.manifest.get(boundaryOrId) : boundaryOrId; if (!boundary || this.pending.has(boundary.id) || this.hydrated.has(boundary.id)) return null; const element = this.root.querySelector?.(boundary.selector); if (!element) { this.emit('missing', boundary); return null; } const run = () => this.hydrate(boundary, element); let handle;
    switch (boundary.policy) {
      case 'idle': handle = typeof requestIdleCallback === 'function' ? requestIdleCallback(run) : setTimeout(run, 1); break;
      case 'visible': if (typeof IntersectionObserver === 'function') { const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) { observer.disconnect(); run(); } }); observer.observe(element); handle = observer; } else run(); break;
      case 'interaction': { const listener = () => { for (const type of ['click', 'focusin', 'pointerdown', 'keydown']) element.removeEventListener(type, listener, true); run(); }; for (const type of ['click', 'focusin', 'pointerdown', 'keydown']) element.addEventListener(type, listener, { once: true, capture: true }); handle = listener; break; }
      case 'media': if (boundary.media && typeof matchMedia === 'function') { const query = matchMedia(boundary.media); if (query.matches) run(); else { const listener = () => { if (query.matches) { query.removeEventListener?.('change', listener); run(); } }; query.addEventListener?.('change', listener); handle = listener; } } else run(); break;
      case 'manual': case 'never': return null;
      default: queueMicrotask(run);
    }
    this.pending.set(boundary.id, handle); return handle;
  }
  async hydrate(boundaryOrId, element = null) {
    const boundary = typeof boundaryOrId === 'string' ? this.manifest.get(boundaryOrId) : boundaryOrId; if (!boundary || this.hydrated.has(boundary.id)) return false; element ||= this.root.querySelector?.(boundary.selector); if (!element) return false;
    for (const dependency of boundary.dependencies) await this.hydrate(dependency);
    this.pending.delete(boundary.id); this.emit('beforeHydrate', boundary, element);
    try {
      let module = null; if (boundary.module) module = await (this.runtime?.security?.imports?.import?.(boundary.module) || import(/* @vite-ignore */ boundary.module));
      const hydrate = module?.hydrate || module?.default?.hydrate || module?.mount || module?.default?.mount;
      if (hydrate) await hydrate(element, { props: boundary.props, state: boundary.state, runtime: this.runtime, boundary });
      else if (boundary.component && this.runtime?.components?.get?.(boundary.component)) { const { ComponentInstance } = await import('../components/ComponentInstance.js'); const instance = new ComponentInstance(this.runtime.components.get(boundary.component), { runtime: this.runtime }); await instance.mount(element, boundary.props); }
      element.dataset.rnHydrated = 'true'; this.hydrated.add(boundary.id); this.replay.replay(element); this.emit('hydrated', boundary, element); return true;
    } catch (error) { this.emit('hydrationError', error, boundary, element); if (this.runtime?.config?.profile === 'strict') throw error; element.dataset.rnHydrationError = error?.code || 'HYDRATION_ERROR'; return false; }
  }
  snapshot() { return { boundaries: this.manifest.boundaries.size, pending: this.pending.size, hydrated: this.hydrated.size }; }
  close() { this.replay.close(); for (const handle of this.pending.values()) { handle?.disconnect?.(); if (typeof handle === 'number') { clearTimeout(handle); globalThis.cancelIdleCallback?.(handle); } } this.pending.clear(); super.close(); }
}
export function hydratePage(options) { const runtime = new HydrationRuntime(options); return runtime.start(); }
export function hydrateComponent(options) { const runtime = new HydrationRuntime(options); return runtime.hydrate(options.boundary || options.id, options.element); }
export async function hydrateIslands(options = {}) { const runtime = new HydrationRuntime(options); await runtime.start(); return runtime; }
