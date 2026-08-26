'use strict';

const path = require('node:path');
const { readFile } = require('node:fs/promises');
const { ValidatorManifestCompiler } = require('./ValidatorManifestCompiler');
const { ValidatorManifestValidator } = require('./ValidatorManifestValidator');
const { atomicWrite, cloneSafe, resolveInside, stableStringify } = require('../platform/support');

class ValidatorManifestManager {
  constructor(options = {}) {
    if (!options.manager) throw new TypeError('ValidatorManifestManager requires a ValidatorManager.');
    this.manager = options.manager;
    this.root = path.resolve(options.root || process.cwd());
    this.file = resolveInside(this.root, options.path || 'storage/framework/validator/validator-manifest.json', 'Validator manifest path');
    this.compiler = options.compiler || new ValidatorManifestCompiler({ manager: this.manager, ...options });
    this.validator = options.validator || new ValidatorManifestValidator(options);
    this.schemas = new Map(); this.cached = null; this.builds = 0; this.writes = 0; this.verifications = 0;
  }
  register(id, schema, options = {}) { const key = String(id || '').trim(); if (!key) throw new TypeError('Validator schema id is required.'); if (this.schemas.has(key) && options.replace !== true) throw new Error(`Validator schema [${key}] is already registered.`); this.schemas.set(key, { id: key, schema, metadata: cloneSafe(options.metadata || {}), options: cloneSafe(options) }); this.cached = null; return this; }
  unregister(id) { const result = this.schemas.delete(String(id)); if (result) this.cached = null; return result; }
  has(id) { return this.schemas.has(String(id)); }
  get(id) { return this.schemas.get(String(id)) || null; }
  list() { return [...this.schemas.values()].map((entry) => ({ id: entry.id, metadata: cloneSafe(entry.metadata), options: cloneSafe(entry.options) })).sort((a, b) => a.id.localeCompare(b.id)); }
  build(options = {}) {
    let manifest;
    if (options.id) { const entry = this.get(options.id); if (!entry) throw Object.assign(new Error(`Validator schema [${options.id}] is not registered.`), { code: 'VALIDATOR_SCHEMA_NOT_REGISTERED' }); manifest = this.compiler.compileSchema(entry.id, entry.schema, { ...entry.options, ...options, metadata: { ...entry.metadata, ...(options.metadata || {}) } }); }
    else manifest = this.compiler.compileRegistry([...this.schemas.values()], options);
    const result = this.validator.validate(manifest); if (!result.ok) { const error = Object.assign(new Error('Validator manifest compilation failed validation.'), { code: 'VALIDATOR_MANIFEST_VALIDATION_FAILED', issues: result.issues }); throw error; }
    this.cached = manifest; this.builds++; return manifest;
  }
  async write(manifest = null, options = {}) { const value = manifest || this.build(options); const result = this.validator.validate(value); if (!result.ok) { const error = Object.assign(new Error('Validator manifest validation failed.'), { code: 'VALIDATOR_MANIFEST_VALIDATION_FAILED', issues: result.issues }); throw error; } await atomicWrite(options.path ? resolveInside(this.root, options.path, 'Validator manifest path') : this.file, `${stableStringify(value, 2)}\n`, 0o600); this.writes++; return { ok: true, path: options.path || this.file, buildId: value.buildId, bytes: value.bytes, schemas: value.schemas?.length || 1 }; }
  async load(options = {}) { const file = options.path ? resolveInside(this.root, options.path, 'Validator manifest path') : this.file; try { const manifest = JSON.parse(await readFile(file, 'utf8')); if (options.cache !== false) this.cached = manifest; return manifest; } catch (error) { if (error?.code === 'ENOENT') return null; throw error; } }
  async verify(options = {}) { this.verifications++; const stored = options.manifest || await this.load(options); if (!stored) return { ok: options.required !== true, missing: true, path: options.path || this.file, issues: options.required ? [{ code: 'VALIDATOR_MANIFEST_MISSING', severity: 'error', remediation: 'Run: node raw validator:manifest:build --write' }] : [] }; const result = this.validator.validate(stored); if (options.compareCurrent === true) { const current = this.build(options); if (current.buildId !== stored.buildId) { result.ok = false; result.issues.push({ code: 'VALIDATOR_MANIFEST_DRIFT', severity: 'error', stored: stored.buildId, current: current.buildId }); } } return { ...result, missing: false, path: options.path || this.file, buildId: stored.buildId, manifest: options.includeManifest === true ? stored : undefined }; }
  async diff(options = {}) { const stored = await this.load(options); const current = this.build(options); return { ok: Boolean(stored) && stored.buildId === current.buildId, changed: !stored || stored.buildId !== current.buildId, stored: stored?.buildId || null, current: current.buildId, storedSchemas: stored?.schemas?.length || (stored ? 1 : 0), currentSchemas: current.schemas?.length || 1 }; }
  snapshot() { return { path: this.file, schemas: this.list(), cachedBuildId: this.cached?.buildId || null, builds: this.builds, writes: this.writes, verifications: this.verifications }; }
}
module.exports = { ValidatorManifestManager };
