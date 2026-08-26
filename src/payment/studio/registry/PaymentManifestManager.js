'use strict';

import path from 'node:path';
import { readFile } from 'node:fs/promises';

import {
  atomicWrite,
  clone,
  ensureInside,
  fileExists,
  sha256,
  stableStringify,
} from '../support/index.js';

export class PaymentManifestManager {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.path = ensureInside(
      this.root,
      path.resolve(this.root, options.path || 'storage/framework/payment/manifest.json'),
      'payment manifest path',
    );
    this.registry = options.registry;
    this.stories = options.storyLoader || null;
    this.version = 1;
  }

  async build(options = {}) {
    await this.registry.discover({ refresh: options.refresh === true });
    const definitions = [];
    for (const entry of this.registry.list()) {
      const source = entry.file ? await readFile(entry.file) : Buffer.from('');
      definitions.push({
        name: entry.name,
        slug: entry.slug,
        source: entry.relativePath,
        sha256: sha256(source),
      });
    }

    const stories = [];
    if (options.includeStories !== false && this.stories) {
      for (const entry of await this.stories.list()) {
        const sourcePath = entry.source ? path.resolve(this.root, entry.source) : null;
        const source = sourcePath && await fileExists(sourcePath)
          ? await readFile(sourcePath)
          : Buffer.from('');
        stories.push({ ...entry, sha256: sha256(source) });
      }
    }

    definitions.sort((left, right) => left.name.localeCompare(right.name));
    stories.sort((left, right) => (
      `${left.definition}:${left.story}`.localeCompare(`${right.definition}:${right.story}`)
    ));

    const digestPayload = { schemaVersion: this.version, definitions, stories };
    const manifest = {
      schemaVersion: this.version,
      generatedAt: new Date().toISOString(),
      definitions,
      stories,
      digest: sha256(stableStringify(digestPayload)),
    };

    if (options.write !== false) {
      await atomicWrite(this.path, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 });
    }
    return Object.freeze(manifest);
  }

  async read() {
    return await fileExists(this.path)
      ? JSON.parse(await readFile(this.path, 'utf8'))
      : null;
  }

  async verify(options = {}) {
    const stored = await this.read();
    if (!stored) {
      return {
        ok: options.required !== true,
        exists: false,
        reason: 'manifest_missing',
      };
    }
    const current = await this.build({ ...options, write: false });
    const mismatch = stored.digest !== current.digest;
    return {
      ok: !mismatch,
      exists: true,
      stored: clone(stored),
      current: clone(current),
      mismatch,
    };
  }
}

export default PaymentManifestManager;
