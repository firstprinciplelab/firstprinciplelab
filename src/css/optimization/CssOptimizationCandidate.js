'use strict';
import { deepFreeze, randomId, sha256 } from '../intelligence/support.js';
export class CssOptimizationCandidate { constructor(input = {}) { this.id = String(input.id || randomId('css-optimization')); this.baseBuildId = input.baseBuildId || null; this.topology = deepFreeze(input.topology || {}); this.metrics = deepFreeze(input.metrics || {}); this.expected = deepFreeze(input.expected || {}); this.state = String(input.state || 'proposed'); this.createdAt = input.createdAt || new Date().toISOString(); this.identity = sha256({ baseBuildId: this.baseBuildId, topology: this.topology, metrics: this.metrics, expected: this.expected }); deepFreeze(this); } }
export default CssOptimizationCandidate;
