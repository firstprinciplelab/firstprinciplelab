'use strict';
import { freeze, kebab, pascal } from '../support/index.js';

export class LiveApplicationDefinition {
  constructor(input = {}) {
    this.name = pascal(input.name || 'LiveApplication');
    this.id = kebab(input.id || this.name);
    this.version = String(input.version || '1.0.0');
    this.basePath = String(input.basePath || '/');
    this.layout = String(input.layout || 'layouts.live.app');
    this.mode = String(input.mode || 'live');
    this.pages = freeze([...(input.pages || [])]);
    this.components = freeze([...(input.components || [])]);
    this.presets = freeze([...(input.presets || [])]);
    this.state = freeze({ driver: null, clustered: false, ...(input.state || {}) });
    this.security = freeze({ requireAuth: true, requireMembership: true, ...(input.security || {}) });
    this.metadata = freeze({ ...(input.metadata || {}) });
    Object.freeze(this);
  }
  toJSON() { return { ...this }; }
}
export default LiveApplicationDefinition;
