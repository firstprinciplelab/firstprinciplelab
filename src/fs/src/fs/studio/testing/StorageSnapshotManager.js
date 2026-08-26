'use strict';

import path from 'node:path';
import { atomicWrite, ensureInside, readJsonFile, stableStringify } from '../support/index.js';

export class StorageSnapshotManager {
  constructor(options = {}) { this.root = path.resolve(options.root || process.cwd()); this.directory = options.directory || 'tests/Storage/__snapshots__'; }
  file(name) { return ensureInside(this.root, path.join(this.root, this.directory, `${String(name).replace(/[^a-zA-Z0-9_.-]/g, '-')}.snap.json`), 'storage snapshot'); }
  normalize(value) {
    const clone = JSON.parse(stableStringify(value));
    scrub(clone);
    return clone;
  }
  async compare(name, value, options = {}) {
    const file = this.file(name);
    const actual = this.normalize(value);
    if (options.update === true) { await atomicWrite(file, `${JSON.stringify(actual, null, 2)}\n`, { root: this.root, mode: 0o600 }); return { ok: true, updated: true, file: path.relative(this.root, file) }; }
    const expected = await readJsonFile(file, null);
    if (expected == null) return { ok: false, missing: true, file: path.relative(this.root, file), actual };
    const ok = stableStringify(expected) === stableStringify(actual);
    return { ok, file: path.relative(this.root, file), expected: ok ? undefined : expected, actual: ok ? undefined : actual };
  }
}

function scrub(value) {
  if (!value || typeof value !== 'object') return;
  for (const key of Object.keys(value)) {
    if (/^(?:id|eventId|operationId|correlationId|createdAt|updatedAt|timestamp|expiresAt)$/i.test(key)) value[key] = `<${key}>`;
    else scrub(value[key]);
  }
}

export default StorageSnapshotManager;
