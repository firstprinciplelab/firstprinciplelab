'use strict';

import {
  mkdir,
  readFile,
  realpath,
  rename,
  unlink,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { boundedInteger, digest, stableStringify } from '../support/safe.js';
import { HelperConfigurationError } from '../errors/HelperError.js';

export class HelperManifest {
  static schemaVersion = 1;

  static compile(registry, options = {}) {
    const stable = {
      schemaVersion: HelperManifest.schemaVersion,
      module: 'rawnode-helpers',
      version: String(options.version || '1.0.0'),
      profile: options.profile || registry.policy?.profile?.name || 'enterprise',
      environment: options.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development',
      definitions: registry.list().map((entry) => entry.toJSON()),
      aliases: Object.fromEntries([...registry.aliases].sort(([a], [b]) => a.localeCompare(b))),
    };
    const buildId = digest(stable);
    return Object.freeze({
      ...stable,
      buildId,
      generatedAt: new Date().toISOString(),
      counts: Object.freeze({
        helpers: stable.definitions.length,
        aliases: Object.keys(stable.aliases).length,
      }),
    });
  }

  static verify(manifest) {
    const issues = [];
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
      return Object.freeze({
        ok: false,
        issues: Object.freeze([{ code: 'HELPER_MANIFEST_INVALID', level: 'error' }]),
      });
    }
    if (manifest.schemaVersion !== HelperManifest.schemaVersion) {
      issues.push({
        code: 'HELPER_MANIFEST_SCHEMA',
        level: 'error',
        expected: HelperManifest.schemaVersion,
        actual: manifest.schemaVersion,
      });
    }
    if (manifest.module !== 'rawnode-helpers') {
      issues.push({ code: 'HELPER_MANIFEST_MODULE', level: 'error' });
    }
    if (!Array.isArray(manifest.definitions)) {
      issues.push({ code: 'HELPER_MANIFEST_DEFINITIONS', level: 'error' });
    }
    if (!manifest.aliases || typeof manifest.aliases !== 'object' || Array.isArray(manifest.aliases)) {
      issues.push({ code: 'HELPER_MANIFEST_ALIASES', level: 'error' });
    }
    const stable = {
      schemaVersion: manifest.schemaVersion,
      module: manifest.module,
      version: manifest.version,
      profile: manifest.profile,
      environment: manifest.environment,
      definitions: manifest.definitions,
      aliases: manifest.aliases,
    };
    if (manifest.buildId !== digest(stable)) {
      issues.push({ code: 'HELPER_MANIFEST_HASH', level: 'error' });
    }
    return Object.freeze({
      ok: !issues.some((issue) => issue.level === 'error'),
      issues: Object.freeze(issues),
    });
  }
}

export class HelperManifestManager {
  constructor(options = {}) {
    this.runtime = options.runtime || null;
    this.root = path.resolve(options.root || process.cwd());
    this.maxBytes = boundedInteger(options.maxBytes, 16 * 1024 * 1024, 1_024, 256 * 1024 * 1024);
    this.path = resolveInsideRoot(
      this.root,
      options.path || 'storage/framework/helpers/helper-manifest.json',
    );
  }

  build(options = {}) {
    return HelperManifest.compile(this.runtime.registry, {
      profile: this.runtime.profile.name,
      environment: this.runtime.app?.environment,
      ...options,
    });
  }

  async write(manifest = null) {
    const value = manifest || this.build();
    const verification = HelperManifest.verify(value);
    if (!verification.ok) {
      throw new HelperConfigurationError('Helper manifest validation failed.', {
        code: 'HELPER_MANIFEST_INVALID',
        details: verification,
      });
    }

    const body = `${stableStringify(value, 2)}\n`;
    const bytes = Buffer.byteLength(body);
    if (bytes > this.maxBytes) {
      throw new HelperConfigurationError(
        `Helper manifest exceeds ${this.maxBytes} bytes.`,
        {
          code: 'HELPER_MANIFEST_BYTES',
          details: { bytes, maxBytes: this.maxBytes },
        },
      );
    }

    await mkdir(path.dirname(this.path), { recursive: true });
    await assertCanonicalParentInsideRoot(this.root, this.path);
    const temporary = `${this.path}.${process.pid}.${Date.now()}.tmp`;
    try {
      await writeFile(temporary, body, { mode: 0o600 });
      await rename(temporary, this.path);
    } catch (error) {
      await unlink(temporary).catch(() => {});
      throw error;
    }
    return Object.freeze({
      ok: true,
      path: this.path,
      buildId: value.buildId,
      helpers: value.counts.helpers,
      bytes,
    });
  }

  async load() {
    try {
      await assertCanonicalFileInsideRoot(this.root, this.path);
      const buffer = await readFile(this.path);
      if (buffer.byteLength > this.maxBytes) {
        throw new HelperConfigurationError(
          `Helper manifest exceeds ${this.maxBytes} bytes.`,
          {
            code: 'HELPER_MANIFEST_BYTES',
            details: { bytes: buffer.byteLength, maxBytes: this.maxBytes },
          },
        );
      }
      return JSON.parse(buffer.toString('utf8'));
    } catch (error) {
      if (error?.code === 'ENOENT') return null;
      throw error;
    }
  }

  async verify(options = {}) {
    const stored = await this.load();
    if (!stored) {
      return Object.freeze({
        ok: options.required !== true,
        missing: true,
        path: this.path,
        issues: options.required
          ? Object.freeze([{ code: 'HELPER_MANIFEST_MISSING', level: 'error' }])
          : Object.freeze([]),
      });
    }
    const result = HelperManifest.verify(stored);
    if (options.compareCurrent) {
      const current = this.build();
      if (current.buildId !== stored.buildId) {
        return Object.freeze({
          ...result,
          ok: false,
          missing: false,
          path: this.path,
          buildId: stored.buildId,
          currentBuildId: current.buildId,
          issues: Object.freeze([
            ...result.issues,
            { code: 'HELPER_MANIFEST_DRIFT', level: 'error' },
          ]),
        });
      }
    }
    return Object.freeze({
      ...result,
      missing: false,
      path: this.path,
      buildId: stored.buildId,
    });
  }
}

function resolveInsideRoot(root, requested) {
  const resolved = path.resolve(root, String(requested));
  if (!insideRoot(root, resolved)) {
    throw new HelperConfigurationError('Helper manifest path resolves outside the application root.', {
      code: 'HELPER_MANIFEST_PATH_OUTSIDE_ROOT',
      details: { root, path: resolved },
    });
  }
  return resolved;
}

async function assertCanonicalParentInsideRoot(root, file) {
  const [canonicalRoot, canonicalParent] = await Promise.all([
    realpath(root),
    realpath(path.dirname(file)),
  ]);
  if (!insideRoot(canonicalRoot, canonicalParent)) {
    throw new HelperConfigurationError('Helper manifest directory resolves outside the application root.', {
      code: 'HELPER_MANIFEST_SYMLINK_OUTSIDE_ROOT',
      details: { root: canonicalRoot, directory: canonicalParent },
    });
  }
}

async function assertCanonicalFileInsideRoot(root, file) {
  const [canonicalRoot, canonicalFile] = await Promise.all([realpath(root), realpath(file)]);
  if (!insideRoot(canonicalRoot, canonicalFile)) {
    throw new HelperConfigurationError('Helper manifest file resolves outside the application root.', {
      code: 'HELPER_MANIFEST_SYMLINK_OUTSIDE_ROOT',
      details: { root: canonicalRoot, path: canonicalFile },
    });
  }
}

function insideRoot(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export default HelperManifest;
