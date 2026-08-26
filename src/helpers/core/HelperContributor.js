'use strict';
export class HelperContributor {
  static owner = null; static version = '1.0.0'; static priority = 0;
  constructor(app = null, options = {}) { this.app = app; this.options = options; }
  owner() { return this.constructor.owner || this.constructor.name || 'application'; }
  define(name, handler, options = {}) { return { ...options, name, handler, owner: options.owner || this.owner(), version: options.version || this.constructor.version || '1.0.0' }; }
  definitions() { return []; }
  async contribute(runtime, context = {}) { const definitions = await this.definitions(context); return runtime.registerMany((definitions || []).map((definition) => ({ owner: this.owner(), version: this.constructor.version || '1.0.0', ...definition }))); }
}
export function defineHelperContributor(input = {}) {
  const owner = String(input.owner || 'application'); const definitions = typeof input.definitions === 'function' ? input.definitions : () => input.definitions || [];
  return Object.freeze({ owner, version: String(input.version || '1.0.0'), priority: Number(input.priority) || 0, async contribute(runtime, context = {}) { const values = await definitions(context); return runtime.registerMany((values || []).map((entry) => ({ owner, version: input.version || '1.0.0', ...entry }))); } });
}
export default HelperContributor;
