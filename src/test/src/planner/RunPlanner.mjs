'use strict';

import path from 'node:path';
import { seededShuffle } from '../internal/random.mjs';

export class RunPlanner {
  constructor(configuration, { durations = {} } = {}) {
    this.config = configuration;
    this.durations = durations;
  }

  plan(files) {
    let selected = Array.from(new Set(files.map((file) => path.resolve(file))));
    const fileFilters = this.config.filters.files || [];
    if (fileFilters.length) selected = selected.filter((file) => fileFilters.some((filter) => file.includes(filter)));
    if (this.config.shuffle) selected = seededShuffle(selected, this.config.seed);
    if (Object.keys(this.durations).length) {
      selected.sort((a, b) => (this.durations[b] || 0) - (this.durations[a] || 0));
    }
    if (this.config.shard) {
      const { index, total } = this.config.shard;
      selected = selected.filter((_file, position) => position % total === index - 1);
    }
    return {
      seed: this.config.seed,
      shard: this.config.shard,
      total: selected.length,
      tasks: selected.map((file, index) => ({ id: `${index + 1}:${file}`, file, index, estimatedDurationMs: this.durations[file] || null })),
    };
  }
}
