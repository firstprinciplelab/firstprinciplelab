'use strict';

const path = require('node:path');
const { pathToFileURL } = require('node:url');

class UniversalRuntimeLoader {
  constructor(options = {}) { this.options = { ...options }; this.moduleFile = options.moduleFile || path.join(__dirname, '../../universal/index.mjs'); this._module = null; this._promise = null; this._manager = null; this.stats = { loads: 0, failures: 0, managerCreates: 0 }; }
  async load() { if (this._module) return this._module; if (this._promise) return this._promise; this._promise = import(pathToFileURL(this.moduleFile).href).then((module) => { this._module = module; this.stats.loads++; return module; }).catch((error) => { this.stats.failures++; this._promise = null; throw error; }); return this._promise; }
  async manager(options = {}) { if (this._manager && options.fresh !== true) return this._manager; const module = await this.load(); const manager = new module.UniversalValidatorManager({ ...this.options, ...options }); this.stats.managerCreates++; if (options.fresh !== true) this._manager = manager; return manager; }
  async compile(schema, options = {}) { return (await this.manager(options.manager || {})).compile(schema, options); }
  async validate(schema, data, context = {}, options = {}) { return (await this.manager(options.manager || {})).validate(schema, data, context, options); }
  async validateAsync(schema, data, context = {}, options = {}) { return (await this.manager(options.manager || {})).validateAsync(schema, data, context, options); }
  async manifest(schema, options = {}) { return (await this.manager(options.manager || {})).manifest(schema, options); }
  snapshot() { return { loaded: Boolean(this._module), loading: Boolean(this._promise), manager: this._manager?.snapshot?.() || null, moduleFile: this.moduleFile, stats: { ...this.stats } }; }
  async close() { await this._manager?.close?.(); this._manager = null; this._module = null; this._promise = null; }
}

module.exports = { UniversalRuntimeLoader };
