
'use strict';

import { createId, deepFreeze } from '../internal/utils.js';

export class HydrationManifest {
  constructor(options = {}) { this.version = options.version || 1; this.buildId = options.buildId || null; this.boundaries = new Map(); this.sequence = 0; }
  add(input = {}) { const id = input.id || `rn-h-${++this.sequence}`; if (this.boundaries.has(id)) throw new Error(`Duplicate hydration boundary: ${id}`); const record = deepFreeze({ id, selector: input.selector || `[data-rn-hydrate="${id}"]`, module: input.module || null, component: input.component || null, props: input.props || {}, state: input.state || null, policy: input.policy || input.hydrate || 'immediate', dependencies: [...(input.dependencies || [])], media: input.media || null, metadata: { ...(input.metadata || {}) } }); this.boundaries.set(id, record); return record; }
  get(id) { return this.boundaries.get(String(id)) || null; }
  toJSON() { return { version: this.version, buildId: this.buildId, boundaries: [...this.boundaries.values()] }; }
  static from(value = {}) { const manifest = new HydrationManifest(value); for (const boundary of value.boundaries || []) manifest.add(boundary); return manifest; }
}
