'use strict';
import { freeze, kebab } from '../support/index.js';
export class LiveStoryDefinition {
  constructor(input = {}) {
    this.name = String(input.name || 'default');
    this.id = kebab(input.id || this.name);
    this.component = String(input.component || '');
    this.props = freeze({ ...(input.props || {}) });
    this.state = freeze({ ...(input.state || {}) });
    this.context = freeze({ ...(input.context || {}) });
    this.steps = freeze([...(input.steps || [])]);
    this.expected = freeze({ ...(input.expected || {}) });
    this.metadata = freeze({ ...(input.metadata || {}) });
    Object.freeze(this);
  }
  toJSON() { return { ...this }; }
}
export default LiveStoryDefinition;
