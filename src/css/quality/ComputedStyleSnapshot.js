'use strict';
import { deepFreeze, sha256 } from '../intelligence/support.js';
export class ComputedStyleSnapshot { constructor(input = {}) { this.target = input.target || null; this.pseudo = input.pseudo || null; this.properties = deepFreeze({ ...(input.properties || input.computed || {}) }); this.theme = input.theme || null; this.viewport = deepFreeze({ ...(input.viewport || {}) }); this.container = deepFreeze({ ...(input.container || {}) }); this.capturedAt = input.capturedAt || new Date().toISOString(); this.identity = sha256({ target: this.target, pseudo: this.pseudo, properties: this.properties, theme: this.theme, viewport: this.viewport, container: this.container }); deepFreeze(this); } }
export default ComputedStyleSnapshot;
