'use strict';
export class FactoryPreviewManager { constructor(options = {}) { this.bridge = options.bridge; this.max = options.max || 1000; } async preview(factory, options = {}) { return Object.freeze({ ok: true, factory: typeof factory === 'string' ? factory : factory?.name || null, records: await this.bridge.preview(factory, { ...options, max: this.max }) }); } }
export default FactoryPreviewManager;
