'use strict';
import { resolveService, redact } from '../support/index.js';
export class QueryCacheDiagnostics { constructor(options = {}) { this.app = options.app || null; } inspect() { const coordinator = resolveService(this.app, ['mongo.cache.coordinator','rawmongo.cache','mongo.cache'], null); return Object.freeze({ ok: Boolean(coordinator), snapshot: redact(coordinator?.snapshot?.() || coordinator?.stats?.() || null) }); } }
export default QueryCacheDiagnostics;
