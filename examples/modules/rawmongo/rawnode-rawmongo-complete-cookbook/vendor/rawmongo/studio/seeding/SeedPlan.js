'use strict';
import { digest, stableValue } from '../support/index.js';
export class SeedPlan { constructor(options = {}) { this.id = options.id || digest({ seed: options.seed, scenario: options.scenario, count: options.count }).slice(0, 24); this.seed = options.seed || null; this.scenario = options.scenario || null; this.count = Number(options.count || 0); this.tenant = options.tenant || null; this.operations = Object.freeze((options.operations || []).map((entry) => stableValue(entry))); this.createdAt = options.createdAt || new Date().toISOString(); Object.freeze(this); } }
export default SeedPlan;
