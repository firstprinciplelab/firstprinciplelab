'use strict';
import { redact, resolveService } from '../support/index.js';
export class DataCacheInspector { constructor(options = {}) { this.app = options.app || null; } inspect(model = null) { const cache = resolveService(this.app, ['mongo.cache','cache','cache.manager'], null); return Object.freeze({ ok: Boolean(cache), model, cache: redact(cache?.snapshot?.() || cache?.stats?.() || null) }); } generations() { const cache = resolveService(this.app, ['mongo.cache','cache'], null); return Object.freeze({ ok: Boolean(cache), generations: redact(cache?.generations?.() || cache?.snapshot?.()?.generations || null) }); } }
export default DataCacheInspector;
