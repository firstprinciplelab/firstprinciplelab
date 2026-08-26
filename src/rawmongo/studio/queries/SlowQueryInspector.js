'use strict';
import { redact, resolveService } from '../support/index.js';
export class SlowQueryInspector { constructor(options = {}) { this.app = options.app || null; } inspect(options = {}) { const metrics = resolveService(this.app, ['mongo.metrics','rawmongo.metrics'], null); const snapshot = metrics?.snapshot?.() || metrics?.slowCommands?.(options) || null; return Object.freeze({ ok: Boolean(metrics), slowQueries: redact(snapshot) }); } }
export default SlowQueryInspector;
