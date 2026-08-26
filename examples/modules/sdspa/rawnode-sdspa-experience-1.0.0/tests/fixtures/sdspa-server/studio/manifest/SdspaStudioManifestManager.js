'use strict';
import path from 'node:path';
import { atomicWrite, digest, exists, readJson, rootOf, stableJson, deepFreeze } from '../support/index.js';
import { SdspaStudioManifestValidator } from './SdspaStudioManifestValidator.js';
export class SdspaStudioManifestManager {
  constructor(options = {}) { this.root = rootOf(options.app, options.root || process.cwd()); this.compiler = options.compiler; this.path = String(options.path || 'storage/framework/sdspa/manifests/sdspa-manifest.json'); this.required = options.required === true; this.validator = options.validator || new SdspaStudioManifestValidator(); this.last = null; }
  file() { return path.resolve(this.root, this.path); }
  async build(options = {}) { this.last = await this.compiler.compile(options); return this.last; }
  async write(options = {}) { const manifest = await this.build(options); await atomicWrite(this.file(), `${stableJson(manifest, 2)}\n`); return deepFreeze({ ok: true, file: this.path, buildId: manifest.buildId, bytes: Buffer.byteLength(stableJson(manifest)) }); }
  async load() { const value = await readJson(this.file(), null); if (!value) throw Object.assign(new Error(`SDSPA Studio manifest is missing: ${this.path}`), { code: 'SDSPA_STUDIO_MANIFEST_MISSING' }); return value; }
  async verify(options = {}) { const required = options.required ?? this.required; if (!(await exists(this.file()))) return deepFreeze({ ok: !required, required, missing: true, file: this.path, issues: required ? [{ level: 'error', code: 'SDSPA_STUDIO_MANIFEST_MISSING' }] : [] }); const manifest = await this.load(); return deepFreeze({ ...this.validator.validate(manifest, { required }), file: this.path, required }); }
  async diff() { const current = await this.load().catch(() => null); const next = await this.build({ refresh: true }); return deepFreeze({ ok: true, current: current?.buildId || null, next: next.buildId, changed: current?.buildId !== next.buildId, currentFingerprint: current ? digest(current) : null, nextFingerprint: digest(next) }); }
  snapshot() { return deepFreeze({ path: this.path, file: this.file(), required: this.required, loaded: Boolean(this.last), buildId: this.last?.buildId || null }); }
}
export default SdspaStudioManifestManager;
