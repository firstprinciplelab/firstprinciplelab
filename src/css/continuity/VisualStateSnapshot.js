'use strict';
import { deepFreeze, randomId } from '../intelligence/support.js';
export class VisualStateSnapshot { constructor(input = {}) { this.id = String(input.id || randomId('visual-state')); this.route = input.route == null ? null : String(input.route); this.focus = input.focus || null; this.scroll = deepFreeze({ x: Number(input.scroll?.x || 0), y: Number(input.scroll?.y || 0) }); this.elements = deepFreeze({ ...(input.elements || {}) }); this.metadata = deepFreeze({ ...(input.metadata || {}) }); this.createdAt = input.createdAt || new Date().toISOString(); deepFreeze(this); } }
export default VisualStateSnapshot;
