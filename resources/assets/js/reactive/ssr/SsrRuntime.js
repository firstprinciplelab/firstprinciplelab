
'use strict';

import { ReactiveRuntime } from '../runtime/ReactiveRuntime.js';
import { StateSerializer } from './StateSerializer.js';
import { AssetCollector } from './AssetCollector.js';
import { HydrationManifest } from '../hydration/HydrationManifest.js';
import { StringRenderer } from '../rendering/StringRenderer.js';

export class SsrRuntime {
  constructor(options = {}) { this.runtime = options.runtime || new ReactiveRuntime({ ...options, server: true, profile: options.profile || 'production' }); this.serializer = options.serializer || new StateSerializer({ buildId: this.runtime.config.buildId, ...(options.state || {}) }); this.assets = new AssetCollector(this.runtime.assets); this.hydration = new HydrationManifest({ buildId: this.runtime.config.buildId }); this.renderer = options.renderer || new StringRenderer({ security: this.runtime.security }); this.scope = this.runtime.scope('ssr-request', { signal: options.signal }); this.context = { runtime: this.runtime, scope: this.scope, assets: this.assets, hydration: this.hydration, signal: this.scope.signal, url: options.url || '/', request: options.request || null, response: options.response || null, state: options.initialState || {} }; this.ownsRuntime = !options.runtime; }
  async render(app, options = {}) { await this.runtime.boot(); const html = await this.runtime.withScope(this.scope, () => this.renderer.render(app, this.context)); return { html, head: this.assets.renderHead(), scripts: this.assets.renderScripts(), state: this.serializer.script({ ...this.context.state, signals: this.runtime.snapshotSignals(), assets: this.runtime.assets.serializeState(), hydration: this.hydration.toJSON() }, { nonce: options.nonce }), context: this.context }; }
  async close() { await this.scope.close(); if (this.ownsRuntime) await this.runtime.close(); }
}

export async function renderToString(app, options = {}) { const ssr = new SsrRuntime(options); try { const result = await ssr.render(app, options); return options.fullResult ? result : result.html; } finally { await ssr.close(); } }
export async function* renderToStream(app, options = {}) { const ssr = new SsrRuntime(options); try { const result = await ssr.render(app, options); if (options.documentStart) yield options.documentStart; if (result.head) yield result.head; yield result.html; yield result.state; if (result.scripts) yield result.scripts; if (options.documentEnd) yield options.documentEnd; } finally { await ssr.close(); } }
