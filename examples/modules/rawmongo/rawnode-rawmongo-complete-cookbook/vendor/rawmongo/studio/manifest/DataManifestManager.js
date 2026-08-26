'use strict';
import path from 'node:path';
import { atomicWrite, exists, rootOf, stableJson } from '../support/index.js';
import { DataManifestValidator } from './DataManifestValidator.js';
export class DataManifestManager {
  constructor(options = {}) { this.app = options.app || null; this.root = rootOf(this.app, options.root); this.path = path.resolve(this.root, options.path || 'storage/framework/data-studio/manifests/data-studio.json'); this.compiler = options.compiler; this.registry = options.registry; this.validator = options.validator || new DataManifestValidator(); }
  async build(options = {}) { await this.registry?.discover?.({ refresh: options.refresh }); return this.compiler.compile(this.registry?.list?.() || [], options); }
  async write(options = {}) { const manifest = options.manifest || await this.build(options); await atomicWrite(this.path, `${stableJson(manifest, 2)}\n`, { mode: 0o600 }); return Object.freeze({ ok: true, path: this.path, manifest }); }
  async read() { if (!(await exists(this.path))) return null; return JSON.parse(await readFile(this.path, 'utf8')); }
  async verify(options = {}) { const manifest = await this.read(); const validation = this.validator.validate(manifest, options); return Object.freeze({ ...validation, path: this.path, manifest }); }
  async diff(options = {}) { const stored = await this.read(); const current = await this.build(options); return Object.freeze({ ok: Boolean(stored), changed: !stored || stored.buildId !== current.buildId, storedBuildId: stored?.buildId || null, currentBuildId: current.buildId, stored, current }); }
}
export default DataManifestManager;
