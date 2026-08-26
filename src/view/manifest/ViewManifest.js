'use strict';

// src/view/manifest/ViewManifest.js

import { createHash } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { COMPILER_VERSION } from '../compiler/index.js';
import { DIRECTIVES_VERSION } from '../compiler/directives.js';

function normalizeCompiler(raw) {
  const value = String(raw || 'ir').trim().toLowerCase();
  if (value === 'legacy') return 'legacy';
  return value.startsWith('ir') ? 'ir' : 'ir';
}

function artifactKey({ compiler = 'ir', target = 'ssr', hydrate = false } = {}) {
  return `${normalizeCompiler(compiler)}:${String(target || 'ssr')}:${hydrate ? 1 : 0}`;
}

function sha256(value) { return createHash('sha256').update(value).digest('hex'); }
function inside(root, candidate) {
  const rel = relative(resolve(root), resolve(candidate));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}
function normalizeVerification(input = {}) {
  return Object.freeze({
    verifyIntegrity: input.verifyIntegrity === true,
    verifyBytes: input.verifyBytes === true,
    strictCompatibility: input.strictCompatibility === true,
    allowV1: input.allowV1 !== false,
    enforceRoot: input.enforceRoot === true,
    maxArtifactBytes: Math.max(1, Number(input.maxArtifactBytes) || 64 * 1024 * 1024),
    allowedRoots: Object.freeze((Array.isArray(input.allowedRoots) ? input.allowedRoots : []).map((root) => resolve(String(root)))),
  });
}

export class ViewManifestError extends Error {
  constructor(message, options = {}) {
    super(message, { cause: options.cause });
    this.name = 'ViewManifestError';
    this.code = options.code || 'VIEW_MANIFEST_ERROR';
    this.details = options.details || null;
  }
}

export class ViewManifest {
  constructor(input = null, options = {}) {
    this.path = options.path ? resolve(options.path) : null;
    this.manifestDir = this.path ? dirname(this.path) : resolve(options.manifestDir || process.cwd());
    this.root = options.root ? resolve(options.root) : null;
    this.verification = normalizeVerification(options.verification || {});
    this.version = 'rawnode-view-manifest:v1';
    this.schemaVersion = 1;
    this.createdAt = null;
    this.buildId = null;
    this.compilerVersion = null;
    this.directivesVersion = null;
    this.views = Object.create(null);
    this._verified = new Map();
    if (input && typeof input === 'object') this.loadObject(input);
  }

  static async fromFile(filePath, options = {}) {
    const absolute = resolve(filePath);
    const raw = await readFile(absolute, 'utf8');
    let parsed;
    try { parsed = JSON.parse(raw); }
    catch (cause) {
      throw new ViewManifestError(`RawNode View manifest is not valid JSON: ${absolute}`, {
        code: 'VIEW_MANIFEST_JSON_INVALID', cause, details: { path: absolute },
      });
    }
    return new ViewManifest(parsed, { ...options, path: absolute });
  }

  loadObject(input = {}) {
    this.version = input.version || this.version;
    this.schemaVersion = Number(input.schemaVersion || (/v2$/i.test(this.version) ? 2 : 1));
    if (![1, 2].includes(this.schemaVersion)) {
      throw new ViewManifestError(`Unsupported RawNode View manifest schema ${this.schemaVersion}.`, {
        code: 'VIEW_MANIFEST_SCHEMA_UNSUPPORTED', details: { schemaVersion: this.schemaVersion },
      });
    }
    if (this.schemaVersion === 1 && !this.verification.allowV1) {
      throw new ViewManifestError('RawNode View manifest v1 is disabled by the active compatibility profile.', {
        code: 'VIEW_MANIFEST_V1_DISABLED',
      });
    }
    this.root = input.root
      ? (isAbsolute(input.root) ? resolve(input.root) : resolve(this.manifestDir, input.root))
      : this.root;
    this.createdAt = input.createdAt || null;
    this.buildId = input.buildId || null;
    this.compilerVersion = input.compilerVersion || input.compilerAbi || null;
    this.directivesVersion = input.directivesVersion || null;
    this.views = input.views && typeof input.views === 'object' ? input.views : Object.create(null);
    this._verified.clear();
    return this;
  }

  toJSON() {
    return {
      schemaVersion: this.schemaVersion,
      version: this.version,
      root: this.root,
      createdAt: this.createdAt,
      buildId: this.buildId,
      compilerVersion: this.compilerVersion,
      directivesVersion: this.directivesVersion,
      views: this.views,
    };
  }

  snapshot() {
    return Object.freeze({
      schemaVersion: this.schemaVersion,
      version: this.version,
      root: this.root,
      path: this.path,
      createdAt: this.createdAt,
      buildId: this.buildId,
      compilerVersion: this.compilerVersion,
      directivesVersion: this.directivesVersion,
      views: Object.keys(this.views).length,
      verifiedArtifacts: this._verified.size,
      verification: this.verification,
    });
  }

  has(viewName, opts = {}) { return !!this.get(viewName, opts); }

  get(viewName, opts = {}) {
    const rec = this.views[String(viewName)] || this._findByFile(viewName);
    if (!rec) return null;
    const key = artifactKey(opts);
    const artifact = rec.artifacts?.[key] || null;
    return artifact ? { viewName: String(viewName), record: rec, artifact, key } : null;
  }

  artifactPath(artifact) {
    const value = artifact?.path || artifact?.file;
    if (!value) throw new ViewManifestError('View manifest artifact path is missing.', { code: 'VIEW_MANIFEST_ARTIFACT_PATH_MISSING' });
    return isAbsolute(value) ? resolve(value) : resolve(this.manifestDir, value);
  }

  _allowedArtifactRoots() {
    const roots = [this.manifestDir, ...this.verification.allowedRoots];
    return Array.from(new Set(roots.map((root) => resolve(root))));
  }

  async verifyArtifact(found, options = {}) {
    const artifact = found?.artifact || found;
    const filePath = this.artifactPath(artifact);
    const expectedHash = artifact.hash || null;
    const cacheKey = `${filePath}:${expectedHash || ''}:${artifact.bytes ?? ''}`;
    if (this._verified.has(cacheKey) && options.refresh !== true) return this._verified.get(cacheKey);

    if (this.verification.enforceRoot && !this._allowedArtifactRoots().some((root) => inside(root, filePath))) {
      throw new ViewManifestError('View manifest artifact resolves outside allowed artifact roots.', {
        code: 'VIEW_MANIFEST_ARTIFACT_OUTSIDE_ROOT',
        details: { filePath, allowedRoots: this._allowedArtifactRoots() },
      });
    }

    let canonical;
    let information;
    try {
      canonical = await realpath(filePath);
      information = await stat(canonical);
    } catch (cause) {
      throw new ViewManifestError(`View manifest artifact is unavailable: ${filePath}`, {
        code: 'VIEW_MANIFEST_ARTIFACT_UNAVAILABLE', cause, details: { filePath },
      });
    }
    if (!information.isFile()) {
      throw new ViewManifestError('View manifest artifact is not a regular file.', {
        code: 'VIEW_MANIFEST_ARTIFACT_NOT_FILE', details: { filePath: canonical },
      });
    }
    if (information.size > this.verification.maxArtifactBytes) {
      throw new ViewManifestError('View manifest artifact exceeds the configured byte limit.', {
        code: 'VIEW_MANIFEST_ARTIFACT_TOO_LARGE',
        details: { filePath: canonical, bytes: information.size, maximum: this.verification.maxArtifactBytes },
      });
    }
    if (this.verification.enforceRoot && !this._allowedArtifactRoots().some((root) => inside(root, canonical))) {
      throw new ViewManifestError('View manifest artifact escapes an allowed root through a symbolic link.', {
        code: 'VIEW_MANIFEST_ARTIFACT_SYMLINK_ESCAPE',
        details: { filePath, canonical, allowedRoots: this._allowedArtifactRoots() },
      });
    }

    const bytes = await readFile(canonical);
    if (this.verification.verifyBytes && artifact.bytes != null && Number(artifact.bytes) !== bytes.byteLength) {
      throw new ViewManifestError('View manifest artifact byte size does not match the manifest.', {
        code: 'VIEW_MANIFEST_ARTIFACT_SIZE_MISMATCH',
        details: { filePath: canonical, expected: Number(artifact.bytes), actual: bytes.byteLength },
      });
    }
    const actualHash = (this.verification.verifyIntegrity || expectedHash) ? sha256(bytes) : null;
    if (this.verification.verifyIntegrity && !expectedHash) {
      throw new ViewManifestError('View manifest artifact is missing an integrity hash.', {
        code: 'VIEW_MANIFEST_ARTIFACT_HASH_MISSING', details: { filePath: canonical },
      });
    }
    if (this.verification.verifyIntegrity && actualHash !== expectedHash) {
      throw new ViewManifestError('View manifest artifact integrity verification failed.', {
        code: 'VIEW_MANIFEST_ARTIFACT_HASH_MISMATCH',
        details: { filePath: canonical, expected: expectedHash, actual: actualHash },
      });
    }

    const result = Object.freeze({ ok: true, filePath: canonical, bytes, hash: actualHash, size: bytes.byteLength });
    this._verified.set(cacheKey, result);
    return result;
  }

  async verify(options = {}) {
    const errors = [];
    const warnings = [];
    if (this.schemaVersion === 1) warnings.push({ code: 'VIEW_MANIFEST_V1_COMPAT', message: 'Manifest v1 is accepted through the compatibility reader.' });
    if (this.verification.strictCompatibility) {
      if (this.compilerVersion && this.compilerVersion !== COMPILER_VERSION) errors.push({ code: 'VIEW_MANIFEST_COMPILER_MISMATCH', expected: COMPILER_VERSION, actual: this.compilerVersion });
      if (this.directivesVersion && this.directivesVersion !== DIRECTIVES_VERSION) errors.push({ code: 'VIEW_MANIFEST_DIRECTIVES_MISMATCH', expected: DIRECTIVES_VERSION, actual: this.directivesVersion });
    }

    let artifacts = 0;
    for (const [viewName, record] of Object.entries(this.views)) {
      for (const [key, artifact] of Object.entries(record?.artifacts || {})) {
        artifacts++;
        try { await this.verifyArtifact({ viewName, record, artifact, key }, options); }
        catch (error) { errors.push({ viewName, key, code: error?.code || 'VIEW_MANIFEST_VERIFY_FAILED', message: error?.message || String(error), details: error?.details || null }); }
      }
    }

    const report = Object.freeze({
      ok: errors.length === 0,
      schemaVersion: this.schemaVersion,
      version: this.version,
      buildId: this.buildId,
      views: Object.keys(this.views).length,
      artifacts,
      errors: Object.freeze(errors),
      warnings: Object.freeze(warnings),
    });
    if (!report.ok && options.throwOnError === true) {
      throw new ViewManifestError('RawNode View manifest verification failed.', {
        code: 'VIEW_MANIFEST_VERIFICATION_FAILED', details: report,
      });
    }
    return report;
  }

  async load(viewName, opts = {}) {
    const found = this.get(viewName, opts);
    if (!found) return null;
    const target = String(opts.target || 'ssr');
    const verified = await this.verifyArtifact(found);
    opts.executionBudget?.checkpoint?.('manifest:load');
    if (target === 'dom') return verified.bytes.toString('utf8');

    const token = found.artifact.hash || this.buildId || found.record.hash || 'artifact';
    const importUrl = `${pathToFileURL(verified.filePath).href}?rnvm=${encodeURIComponent(token)}`;
    const mod = await import(importUrl);
    const renderer = mod.default || mod.render || null;
    if (typeof renderer !== 'function') {
      throw new ViewManifestError('SSR view artifact does not export a render function.', {
        code: 'VIEW_MANIFEST_RENDER_EXPORT_MISSING', details: { filePath: verified.filePath },
      });
    }
    return renderer;
  }

  _findByFile(viewName) {
    let needle;
    try { needle = resolve(String(viewName)); } catch { return null; }
    for (const rec of Object.values(this.views)) {
      if (!rec || !rec.file) continue;
      try {
        const candidate = isAbsolute(rec.file)
          ? resolve(rec.file)
          : resolve(this.root || process.cwd(), rec.file);
        if (candidate === needle) return rec;
      } catch {}
    }
    return null;
  }
}

export { artifactKey };
export default ViewManifest;
