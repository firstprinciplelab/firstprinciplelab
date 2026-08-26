'use strict';

import path from 'node:path';
import { LiveManifestCompiler } from '../compiler/LiveManifestCompiler.js';
import { atomicWrite, digest, exists, readJson, rootOf, stableJson } from '../support/index.js';
import { LiveStudioValidationError } from '../errors/LiveStudioError.js';

export class LiveManifestManager {
  constructor({ app = null, root = null, registry, stories = null, path: manifestPath = 'storage/framework/live/manifests/live-studio.json' } = {}) {
    this.root = rootOf(app, root || process.cwd());
    this.path = manifestPath;
    this.compiler = new LiveManifestCompiler({ registry, stories, app, root: this.root });
  }

  file() { return path.resolve(this.root, this.path); }

  async build(options = {}) { return this.compiler.compile(options); }

  async write(options = {}) {
    const manifest = await this.build(options);
    await atomicWrite(this.file(), `${stableJson(manifest, 2)}\n`);
    return { ...manifest, path: this.path };
  }

  async read() { return readJson(this.file(), null); }

  async verify({ required = false, refresh = false } = {}) {
    const fileExists = await exists(this.file());
    if (!fileExists) {
      if (required) throw new LiveStudioValidationError(`Live manifest is required but missing at [${this.path}].`);
      return { ok: true, exists: false, required, path: this.path, current: null, expected: null };
    }
    const current = await this.read();
    const expected = await this.build({ refresh });
    const currentFingerprint = current?.buildId || digest({ ...current, buildId: undefined });
    const expectedFingerprint = expected?.buildId;
    return {
      ok: currentFingerprint === expectedFingerprint && current?.schemaVersion === expected?.schemaVersion,
      exists: true,
      required,
      path: this.path,
      current: currentFingerprint,
      expected: expectedFingerprint,
      errors: current?.errors || [],
    };
  }

  async diff() {
    const current = await this.read();
    const expected = await this.build({ refresh: true });
    if (!current) return { changed: true, reason: 'missing', added: expected.components.map((item) => item.id), removed: [], changedComponents: [] };
    const before = new Map((current.components || []).map((item) => [item.id, item.fingerprint]));
    const after = new Map((expected.components || []).map((item) => [item.id, item.fingerprint]));
    const added = [...after.keys()].filter((key) => !before.has(key));
    const removed = [...before.keys()].filter((key) => !after.has(key));
    const changedComponents = [...after.keys()].filter((key) => before.has(key) && before.get(key) !== after.get(key));
    return { changed: added.length + removed.length + changedComponents.length > 0, added, removed, changedComponents, current: current.buildId || null, expected: expected.buildId };
  }
}
export default LiveManifestManager;
