'use strict';
import path from 'node:path';
import { atomicWrite, digest, exists, readJson, rootOf, stableJson, deepFreeze, kebab } from '../support/index.js';
export class SdspaSnapshotManager {
  constructor(options = {}) { this.root = rootOf(options.app, options.root || process.cwd()); this.directory = String(options.directory || 'storage/framework/sdspa/snapshots'); }
  file(subject, story = 'default') { return path.resolve(this.root, this.directory, kebab(subject), `${kebab(story)}.json`); }
  async compare(subject, story, value, options = {}) { const file = this.file(subject, story); const normalized = { subject, story, value }; const fingerprint = digest(normalized); if (options.update === true || !(await exists(file))) { if (options.update !== true && !(await exists(file))) return deepFreeze({ ok: false, missing: true, subject, story, expected: null, actual: fingerprint, file: path.relative(this.root, file).replaceAll('\\', '/') }); await atomicWrite(file, `${stableJson({ ...normalized, fingerprint }, 2)}\n`); return deepFreeze({ ok: true, updated: true, subject, story, fingerprint, file: path.relative(this.root, file).replaceAll('\\', '/') }); } const expected = await readJson(file); return deepFreeze({ ok: expected?.fingerprint === fingerprint, updated: false, subject, story, expected: expected?.fingerprint || null, actual: fingerprint, file: path.relative(this.root, file).replaceAll('\\', '/') }); }
}
export default SdspaSnapshotManager;
