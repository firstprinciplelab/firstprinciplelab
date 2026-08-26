'use strict';

import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  UNIVERSAL_DEFAULT_LIMITS,
  UNIVERSAL_VIEW_MANIFEST_SCHEMA_VERSION,
  UNIVERSAL_VIEW_MANIFEST_VERSION,
  UNIVERSAL_VIEW_PROTOCOL_VERSION,
  UNIVERSAL_VIEW_VERSION,
} from '../constants.js';
import { UniversalViewManifestError } from '../errors/UniversalViewError.js';
import { byteLength, deepFreeze, insideRoot, readJson, sha256, stableStringify } from '../support/safe.js';
import { createUniversalViewDescriptor } from '../UniversalViewDescriptor.js';

function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }

export class UniversalViewManifest {
  constructor(input = {}, options = {}) {
    this.path = options.path ? path.resolve(options.path) : null;
    this.baseDirectory = this.path ? path.dirname(this.path) : path.resolve(options.baseDirectory || process.cwd());
    this.options = deepFreeze({
      verifyIntegrity: options.verifyIntegrity !== false,
      verifyArtifacts: options.verifyArtifacts !== false,
      enforceRoot: options.enforceRoot !== false,
      maxBytes: Number(options.maxBytes) || UNIVERSAL_DEFAULT_LIMITS.maxManifestBytes,
      maxViews: Number(options.maxViews) || UNIVERSAL_DEFAULT_LIMITS.maxManifestViews,
      allowedRoots: Object.freeze((options.allowedRoots || []).map((root) => path.resolve(root))),
    });
    this.loadObject(input);
  }

  static async fromFile(file, options = {}) {
    const absolute = path.resolve(file);
    const input = await readJson(absolute, { maxBytes: options.maxBytes || UNIVERSAL_DEFAULT_LIMITS.maxManifestBytes });
    return new UniversalViewManifest(input, { ...options, path: absolute });
  }

  loadObject(input = {}) {
    const source = object(input);
    this.schemaVersion = Number(source.schemaVersion) || UNIVERSAL_VIEW_MANIFEST_SCHEMA_VERSION;
    this.version = String(source.version || UNIVERSAL_VIEW_MANIFEST_VERSION);
    if (this.schemaVersion !== UNIVERSAL_VIEW_MANIFEST_SCHEMA_VERSION || this.version !== UNIVERSAL_VIEW_MANIFEST_VERSION) {
      throw new UniversalViewManifestError(`Unsupported Universal View manifest ${this.version} schema ${this.schemaVersion}.`, {
        code: 'UNIVERSAL_VIEW_MANIFEST_SCHEMA_UNSUPPORTED',
        details: { version: this.version, schemaVersion: this.schemaVersion },
      });
    }
    this.protocolVersion = Number(source.protocolVersion) || UNIVERSAL_VIEW_PROTOCOL_VERSION;
    this.runtimeVersion = String(source.runtimeVersion || UNIVERSAL_VIEW_VERSION);
    this.createdAt = source.createdAt || null;
    this.buildId = source.buildId ? String(source.buildId) : null;
    this.viewManifest = object(source.viewManifest);
    this.browser = object(source.browser);
    this.views = object(source.views);
    this.integrity = object(source.integrity);
    if (Object.keys(this.views).length > this.options.maxViews) {
      throw new UniversalViewManifestError(`Universal View manifest exceeds ${this.options.maxViews} views.`, { code: 'UNIVERSAL_VIEW_MANIFEST_VIEW_LIMIT' });
    }
    return this;
  }

  toJSON(options = {}) {
    const value = {
      schemaVersion: this.schemaVersion,
      version: this.version,
      protocolVersion: this.protocolVersion,
      runtimeVersion: this.runtimeVersion,
      createdAt: this.createdAt,
      buildId: this.buildId,
      viewManifest: this.viewManifest,
      browser: this.browser,
      views: this.views,
    };
    if (options.includeIntegrity !== false) value.integrity = this.integrity;
    return value;
  }

  get(viewName) {
    const record = this.views[String(viewName)] || null;
    return record ? createUniversalViewDescriptor(record, { allowCustom: true }) : null;
  }

  has(viewName) { return Object.prototype.hasOwnProperty.call(this.views, String(viewName)); }

  snapshot() {
    return deepFreeze({
      schemaVersion: this.schemaVersion,
      version: this.version,
      protocolVersion: this.protocolVersion,
      runtimeVersion: this.runtimeVersion,
      path: this.path,
      createdAt: this.createdAt,
      buildId: this.buildId,
      views: Object.keys(this.views).length,
      viewManifest: this.viewManifest,
      browser: this.browser,
      integrity: this.integrity,
    });
  }

  async verify(options = {}) {
    const errors = [];
    const warnings = [];
    const canonical = stableStringify(this.toJSON({ includeIntegrity: false }));
    const bytes = byteLength(canonical);
    if (bytes > this.options.maxBytes) errors.push({ code: 'UNIVERSAL_VIEW_MANIFEST_BYTES', bytes, maxBytes: this.options.maxBytes });
    if (this.options.verifyIntegrity) {
      if (!this.integrity?.sha256) errors.push({ code: 'UNIVERSAL_VIEW_MANIFEST_HASH_MISSING' });
      else if (sha256(canonical) !== this.integrity.sha256) errors.push({ code: 'UNIVERSAL_VIEW_MANIFEST_HASH_MISMATCH', expected: this.integrity.sha256, actual: sha256(canonical) });
    }
    if (this.protocolVersion !== UNIVERSAL_VIEW_PROTOCOL_VERSION) errors.push({ code: 'UNIVERSAL_VIEW_PROTOCOL_MISMATCH', expected: UNIVERSAL_VIEW_PROTOCOL_VERSION, actual: this.protocolVersion });
    if (this.runtimeVersion !== UNIVERSAL_VIEW_VERSION) warnings.push({ code: 'UNIVERSAL_VIEW_RUNTIME_VERSION_MISMATCH', expected: UNIVERSAL_VIEW_VERSION, actual: this.runtimeVersion });

    for (const [viewName, record] of Object.entries(this.views)) {
      try {
        const descriptor = createUniversalViewDescriptor(record, { allowCustom: true });
        if (descriptor.view !== viewName) {
          errors.push({
            code: 'UNIVERSAL_VIEW_MANIFEST_VIEW_NAME_MISMATCH',
            viewName,
            descriptorView: descriptor.view,
          });
        }
        if (this.buildId && descriptor.toJSON().buildId && descriptor.toJSON().buildId !== this.buildId) {
          errors.push({
            code: 'UNIVERSAL_VIEW_MANIFEST_BUILD_MISMATCH',
            viewName,
            expected: this.buildId,
            actual: descriptor.toJSON().buildId,
          });
        }
      } catch (error) {
        errors.push({
          code: error?.code || 'UNIVERSAL_VIEW_MANIFEST_DESCRIPTOR_INVALID',
          viewName,
          message: error?.message || String(error),
        });
      }
    }

    if (this.viewManifest?.path && this.viewManifest?.sha256) {
      const referenced = path.resolve(this.baseDirectory, this.viewManifest.path);
      const roots = [this.baseDirectory, ...this.options.allowedRoots];
      if (this.options.enforceRoot && !roots.some((root) => insideRoot(root, referenced))) {
        errors.push({
          code: 'UNIVERSAL_VIEW_REFERENCED_MANIFEST_OUTSIDE_ROOT',
          file: referenced,
        });
      } else {
        try {
          const payload = await readFile(await realpath(referenced));
          const actual = sha256(payload);
          if (actual !== this.viewManifest.sha256) {
            errors.push({
              code: 'UNIVERSAL_VIEW_REFERENCED_MANIFEST_HASH_MISMATCH',
              file: referenced,
              expected: this.viewManifest.sha256,
              actual,
            });
          }
        } catch (error) {
          errors.push({
            code: error?.code || 'UNIVERSAL_VIEW_REFERENCED_MANIFEST_UNAVAILABLE',
            file: referenced,
            message: error?.message || String(error),
          });
        }
      }
    }

    let artifacts = 0;
    if (this.options.verifyArtifacts) {
      for (const [viewName, record] of Object.entries(this.views)) {
        for (const [kind, artifact] of Object.entries(record?.artifacts || {})) {
          if (!artifact?.module || String(artifact.module).startsWith('#') || /^https?:/i.test(String(artifact.module))) continue;
          if (!String(artifact.module).startsWith('/')) continue;
          const publicRoot = options.publicRoot ? path.resolve(options.publicRoot) : null;
          if (!publicRoot) { warnings.push({ code: 'UNIVERSAL_VIEW_PUBLIC_ROOT_UNAVAILABLE', viewName, kind }); continue; }
          const absolute = path.resolve(publicRoot, `.${artifact.module}`);
          const roots = [publicRoot, ...this.options.allowedRoots];
          if (this.options.enforceRoot && !roots.some((root) => insideRoot(root, absolute))) {
            errors.push({ code: 'UNIVERSAL_VIEW_ARTIFACT_OUTSIDE_ROOT', viewName, kind, file: absolute });
            continue;
          }
          artifacts++;
          try {
            const canonicalFile = await realpath(absolute);
            const info = await stat(canonicalFile);
            if (!info.isFile()) throw Object.assign(new Error('not a regular file'), { code: 'UNIVERSAL_VIEW_ARTIFACT_NOT_FILE' });
            const payload = await readFile(canonicalFile);
            if (artifact.bytes != null && Number(artifact.bytes) !== payload.length) errors.push({ code: 'UNIVERSAL_VIEW_ARTIFACT_SIZE_MISMATCH', viewName, kind, expected: artifact.bytes, actual: payload.length });
            if (artifact.sha256 && sha256(payload) !== artifact.sha256) errors.push({ code: 'UNIVERSAL_VIEW_ARTIFACT_HASH_MISMATCH', viewName, kind, expected: artifact.sha256, actual: sha256(payload) });
          } catch (error) {
            errors.push({ code: error?.code || 'UNIVERSAL_VIEW_ARTIFACT_UNAVAILABLE', viewName, kind, file: absolute, message: error?.message || String(error) });
          }
        }
      }
    }

    const report = deepFreeze({
      ok: errors.length === 0,
      version: this.version,
      schemaVersion: this.schemaVersion,
      protocolVersion: this.protocolVersion,
      runtimeVersion: this.runtimeVersion,
      buildId: this.buildId,
      views: Object.keys(this.views).length,
      artifacts,
      bytes,
      errors,
      warnings,
    });
    if (!report.ok && options.throwOnError === true) {
      throw new UniversalViewManifestError('RawNode Universal View manifest verification failed.', {
        code: 'UNIVERSAL_VIEW_MANIFEST_VERIFICATION_FAILED',
        details: report,
      });
    }
    return report;
  }
}

export default UniversalViewManifest;
