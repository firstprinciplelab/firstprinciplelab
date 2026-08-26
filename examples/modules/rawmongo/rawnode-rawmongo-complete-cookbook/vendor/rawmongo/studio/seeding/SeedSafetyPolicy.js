'use strict';
import { DataMutationDeniedError } from '../errors/DataStudioError.js';
export class SeedSafetyPolicy {
  constructor(options = {}) { this.allowProduction = options.allowProduction === true; this.maxRecords = options.maxRecords || 1_000_000; this.requireReason = options.requireReason !== false; }
  assess(seed = {}, context = {}) { const environment = String(context.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase(); const production = ['production','prod'].includes(environment); const issues = []; if (production && !this.allowProduction && context.allowProduction !== true) issues.push({ code: 'DATA_SEED_PRODUCTION_DISABLED' }); if (this.requireReason && !context.reason) issues.push({ code: 'DATA_SEED_REASON_REQUIRED' }); const count = Number(context.count || seed.count || 0); if (count > this.maxRecords) issues.push({ code: 'DATA_SEED_LIMIT_EXCEEDED', count, maxRecords: this.maxRecords }); if (seed.idempotent === false && production) issues.push({ code: 'DATA_SEED_NOT_IDEMPOTENT' }); return Object.freeze({ ok: !issues.length, environment, production, issues: Object.freeze(issues) }); }
  assert(seed, context = {}) { const result = this.assess(seed, context); if (!result.ok) throw new DataMutationDeniedError('seed', { issues: result.issues }); return result; }
}
export default SeedSafetyPolicy;
