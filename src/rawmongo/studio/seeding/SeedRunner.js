'use strict';
import { SeedPlan } from './SeedPlan.js';
import { SeedSafetyPolicy } from './SeedSafetyPolicy.js';
import { SeedExecutionJournal } from './SeedExecutionJournal.js';
export class SeedRunner {
  constructor(options = {}) { this.policy = options.policy || new SeedSafetyPolicy(options); this.journal = options.journal || new SeedExecutionJournal(options); this.factories = options.factories || null; }
  plan(seed, options = {}) { return new SeedPlan({ seed: seed?.id || seed?.name || seed, scenario: options.scenario, count: options.count || seed?.count || 0, tenant: options.tenant, operations: options.operations || [] }); }
  async run(seed, options = {}) { this.policy.assert(seed, options); const plan = options.plan || this.plan(seed, options); const record = { id: plan.id, status: 'running', startedAt: new Date().toISOString(), plan }; await this.journal.write(record); try { const result = typeof seed?.run === 'function' ? await seed.run(options) : typeof seed?.seeder?.run === 'function' ? await seed.seeder.run(options) : await this.factories?.persist?.(seed?.id || seed, options); record.status = 'completed'; record.completedAt = new Date().toISOString(); record.result = result; await this.journal.write(record); return Object.freeze(record); } catch (error) { record.status = 'failed'; record.failedAt = new Date().toISOString(); record.error = { name: error.name, code: error.code || null, message: error.message }; await this.journal.write(record); throw error; } }
}
export default SeedRunner;
