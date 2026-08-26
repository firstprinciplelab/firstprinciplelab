'use strict';

import path from 'node:path';
import { JsonCache } from './JsonCache.mjs';

export class RunCaches {
  constructor(configuration) {
    const root = configuration.cache.directory;
    this.enabled = configuration.cache.enabled !== false;
    this.durations = new JsonCache(path.join(root, 'durations.json'), { schemaVersion: 1, files: {} });
    this.failures = new JsonCache(path.join(root, 'failures.json'), { schemaVersion: 1, files: [] });
  }

  async durationMap() { return this.enabled ? (await this.durations.load()).files || {} : {}; }
  async recordDuration(file, milliseconds) {
    if (!this.enabled) return;
    const cache = await this.durations.load();
    const previous = cache.files[file];
    cache.files[file] = previous == null ? milliseconds : Number((previous * 0.7 + milliseconds * 0.3).toFixed(2));
    this.durations.dirty = true;
  }
  async failedFiles() { return this.enabled ? (await this.failures.load()).files || [] : []; }
  async recordFailures(files) { if (this.enabled) await this.failures.set('files', Array.from(new Set(files))); }
  async save() { if (!this.enabled) return; await Promise.all([this.durations.save(), this.failures.save()]); }
}
