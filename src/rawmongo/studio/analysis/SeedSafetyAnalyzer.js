'use strict';
export class SeedSafetyAnalyzer {
  analyze(seedInput, context = {}) {
    const seed = seedInput?.definition || seedInput || {}; const environment = String(context.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase(); const issues = [];
    const allowed = new Set(seed.environment || ['development', 'testing']);
    if (!allowed.has(environment)) issues.push({ level: 'error', code: 'DATA_SEED_ENVIRONMENT_DENIED', environment, allowed: [...allowed] });
    if (seed.idempotent !== true) issues.push({ level: environment === 'production' ? 'error' : 'warning', code: 'DATA_SEED_NOT_IDEMPOTENT' });
    if (!Number.isSafeInteger(seed.maxRecords) || seed.maxRecords < 0) issues.push({ level: 'error', code: 'DATA_SEED_LIMIT_INVALID' });
    if (context.production && context.allowProduction !== true) issues.push({ level: 'error', code: 'DATA_SEED_PRODUCTION_DISABLED' });
    return Object.freeze({ ok: !issues.some((entry) => entry.level === 'error'), environment, issues: Object.freeze(issues) });
  }
}
export default SeedSafetyAnalyzer;
