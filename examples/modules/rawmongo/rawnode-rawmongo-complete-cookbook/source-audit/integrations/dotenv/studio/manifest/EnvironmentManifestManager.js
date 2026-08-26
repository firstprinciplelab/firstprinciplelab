'use strict';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  atomicWrite,
  digest,
  exists,
  stableJson,
  stableValue,
  within,
} from '../support/index.js';

export class EnvironmentManifestManager {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.path = options.path
      || 'storage/framework/environment-studio/manifests/environment-studio.json';
    this.required = options.required === true;
    this.schemaVersion = 1;
  }

  compile({ registry, analysis, environment = 'development' } = {}) {
    const modules = registry.list().map((module) => {
      const value = { ...module };
      delete value.Definition;
      return stableValue(value);
    });
    const sourcePlan = stableValue({
      environment,
      sources: (analysis?.plan?.sources || []).map((source) => ({
        id: source.id,
        role: source.role,
        priority: source.priority,
        relativePath: source.relativePath || null,
        encrypted: source.encrypted === true,
        exists: source.exists !== false,
      })),
    });
    const ownership = stableValue(analysis?.ownership || []);
    const body = {
      schemaVersion: this.schemaVersion,
      kind: 'rawnode-environment-studio-manifest',
      environment: String(environment),
      modules,
      ownership,
      sourcePlan,
      coverage: stableValue(analysis?.coverage || {}),
      diagnostics: {
        unknownKeys: stableValue(analysis?.unknown || []),
        unmodeledKeys: stableValue(analysis?.unmodeled || []),
        unmanagedKeys: stableValue(analysis?.unmanaged || []),
        misplacedKeys: stableValue(analysis?.misplaced || []),
        duplicates: stableValue(analysis?.duplicates || []),
        conflicts: stableValue(analysis?.conflicts || []),
      },
    };
    const fingerprint = digest(body);
    return Object.freeze({ ...body, fingerprint });
  }

  absolutePath() {
    return within(this.root, this.path);
  }

  async write(manifest) {
    const file = this.absolutePath();
    await atomicWrite(file, `${stableJson(manifest, 2)}\n`, { mode: 0o600 });
    return Object.freeze({
      path: this.path,
      absolutePath: file,
      fingerprint: manifest.fingerprint,
      bytes: Buffer.byteLength(stableJson(manifest)),
    });
  }

  async read() {
    const file = this.absolutePath();
    if (!(await exists(file))) return null;
    return JSON.parse(await readFile(file, 'utf8'));
  }

  validate(manifest) {
    const issues = [];
    if (!manifest || typeof manifest !== 'object') {
      issues.push({
        code: 'MANIFEST_MISSING',
        message: 'Environment manifest is unavailable.',
      });
    } else {
      if (manifest.schemaVersion !== this.schemaVersion) {
        issues.push({
          code: 'MANIFEST_SCHEMA_VERSION',
          message: `Expected schema version ${this.schemaVersion}.`,
        });
      }
      if (!Array.isArray(manifest.modules)) {
        issues.push({
          code: 'MANIFEST_MODULES',
          message: 'Manifest modules must be an array.',
        });
      }
      const { fingerprint, ...body } = manifest;
      if (!fingerprint || digest(body) !== fingerprint) {
        issues.push({
          code: 'MANIFEST_FINGERPRINT',
          message: 'Manifest fingerprint is invalid.',
        });
      }
      const serialized = stableJson(manifest);
      if (/"(?:value|secretValue|plaintext)"\s*:/.test(serialized)) {
        issues.push({
          code: 'MANIFEST_SECRET_VALUE',
          message: 'Manifest must not contain environment values.',
        });
      }
    }
    return Object.freeze({
      ok: issues.length === 0,
      issues: Object.freeze(issues),
    });
  }

  async verify(expected = null, options = {}) {
    const required = options.required ?? this.required;
    const actual = await this.read();
    if (!actual) {
      return Object.freeze({
        ok: false,
        missing: true,
        required: required === true,
        code: required
          ? 'MANIFEST_REQUIRED_MISSING'
          : 'MANIFEST_MISSING',
        path: this.path,
        fingerprint: null,
        expectedFingerprint: expected?.fingerprint || null,
        matches: false,
        issues: Object.freeze([{
          code: required
            ? 'MANIFEST_REQUIRED_MISSING'
            : 'MANIFEST_MISSING',
          message: required
            ? `Required environment manifest [${this.path}] is missing.`
            : 'Environment manifest is missing.',
          remediation: 'node raw env:manifest:build --write',
        }]),
      });
    }
    const validation = this.validate(actual);
    const matches = expected
      ? actual.fingerprint === expected.fingerprint
      : true;
    return Object.freeze({
      ok: validation.ok && matches,
      missing: false,
      required: required === true,
      code: validation.ok && matches
        ? 'MANIFEST_VALID'
        : 'MANIFEST_INVALID',
      path: this.path,
      fingerprint: actual.fingerprint,
      expectedFingerprint: expected?.fingerprint || null,
      matches,
      issues: validation.issues,
    });
  }

  async diff(expected) {
    const actual = await this.read();
    if (!actual) {
      return Object.freeze({
        changed: true,
        missing: true,
        expectedFingerprint: expected?.fingerprint || null,
        actualFingerprint: null,
      });
    }
    return Object.freeze({
      changed: actual.fingerprint !== expected?.fingerprint,
      missing: false,
      expectedFingerprint: expected?.fingerprint || null,
      actualFingerprint: actual.fingerprint,
    });
  }
}

export default EnvironmentManifestManager;
