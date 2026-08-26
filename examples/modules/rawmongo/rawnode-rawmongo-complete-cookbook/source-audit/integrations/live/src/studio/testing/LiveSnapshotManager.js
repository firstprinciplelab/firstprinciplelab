'use strict';

import path from 'node:path';
import { atomicWrite, digest, exists, readJson, rootOf, stableJson } from '../support/index.js';

export class LiveSnapshotManager {
  constructor({ app = null, root = null, path: snapshotPath = 'storage/framework/live/snapshots' } = {}) {
    this.root = rootOf(app, root || process.cwd()); this.path = snapshotPath;
  }
  file(component, story) { return path.resolve(this.root, this.path, component, `${story}.json`); }
  normalize(value) {
    const copy = JSON.parse(stableJson(value));
    for (const key of ['timestamp', 'startedAt', 'completedAt', 'requestId', 'operationId', 'correlationId']) if (copy && key in copy) copy[key] = '[NORMALIZED]';
    return copy;
  }
  async compare(component, story, value, { update = false } = {}) {
    const normalized = this.normalize(value);
    const file = this.file(component, story);
    if (update || !(await exists(file))) {
      await atomicWrite(file, `${stableJson(normalized, 2)}\n`);
      return { ok: true, updated: true, path: path.relative(this.root, file).replaceAll(path.sep, '/'), checksum: digest(normalized) };
    }
    const expected = await readJson(file, null);
    return { ok: stableJson(expected) === stableJson(normalized), updated: false, path: path.relative(this.root, file).replaceAll(path.sep, '/'), expected: digest(expected), actual: digest(normalized) };
  }
}
export default LiveSnapshotManager;
