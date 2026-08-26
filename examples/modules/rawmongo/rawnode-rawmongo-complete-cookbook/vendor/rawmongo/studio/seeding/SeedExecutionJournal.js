'use strict';
import path from 'node:path';
import { atomicWrite, exists, rootOf, stableJson } from '../support/index.js';
export class SeedExecutionJournal { constructor(options = {}) { this.root = rootOf(options.app, options.root); this.path = path.resolve(this.root, options.path || 'storage/framework/data-studio/seed-journals'); }
  async write(record) { const file = path.join(this.path, `${record.id}.json`); await atomicWrite(file, `${stableJson(record, 2)}\n`, { mode: 0o600 }); return file; }
  async read(id) { const file = path.join(this.path, `${id}.json`); return await exists(file) ? JSON.parse(await readFile(file, 'utf8')) : null; }
}
export default SeedExecutionJournal;
