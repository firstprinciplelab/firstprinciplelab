'use strict';
import path from 'node:path';
import { atomicWrite, digest, exists, rootOf, stableJson } from '../support/index.js';
export class DataSnapshotManager { constructor(options = {}) { this.root = rootOf(options.app, options.root); this.path = path.resolve(this.root, options.path || 'storage/framework/data-studio/snapshots'); }
  file(subject, story = 'default') { return path.join(this.path, String(subject), `${String(story)}.json`); }
  async compare(subject, story, value, options = {}) { const file = this.file(subject, story); const current = stableJson(value, 2); if (options.update || !(await exists(file))) { await atomicWrite(file, `${current}\n`, { mode: 0o600 }); return { ok: true, updated: true, file, digest: digest(current) }; } const stored = (await readFile(file, 'utf8')).trim(); return { ok: stored === current, updated: false, file, expectedDigest: digest(stored), actualDigest: digest(current) }; }
}
export default DataSnapshotManager;
