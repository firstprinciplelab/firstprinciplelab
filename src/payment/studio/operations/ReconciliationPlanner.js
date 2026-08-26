'use strict';

import { PaymentOperationDeniedError } from '../errors/PaymentStudioError.js';
import { clone, redact } from '../support/index.js';

export class ReconciliationPlanner {
  constructor(options = {}) { this.service = options.service || null; this.events = options.events || null; }
  setService(service) { this.service = service; return this; }
  async plan(options = {}) {
    const service = this.service; if (!service) return { ok: false, supported: false, reason: 'reconciliation_unavailable' };
    let plan;
    if (typeof service.plan === 'function') plan = await service.plan({ ...options, dryRun: true, apply: false });
    else if (typeof service.compare === 'function') plan = await service.compare({ ...options, mutate: false });
    else return { ok: false, supported: false, reason: 'plan_api_unavailable', message: 'The reconciliation service does not expose a non-mutating plan API.' };
    return sanitizePlan(plan);
  }
  async apply(planOrOptions = {}, options = {}) {
    if (options.apply !== true) throw new PaymentOperationDeniedError('Reconciliation apply requires explicit apply authorization.', { code: 'PAYMENT_RECONCILIATION_APPLY_REQUIRED' });
    const service = this.service; if (typeof service?.apply === 'function') return await service.apply(planOrOptions, options);
    if (typeof service?.repairLocal === 'function') return await service.repairLocal(planOrOptions, options);
    throw new PaymentOperationDeniedError('Reconciliation service does not expose a reviewed local apply API.', { code: 'PAYMENT_RECONCILIATION_APPLY_UNSUPPORTED' });
  }
}
function sanitizePlan(plan = {}) { const items = plan.items || plan.records || plan.mismatches || []; const groups = { matching: [], providerOnly: [], localOnly: [], amountMismatch: [], currencyMismatch: [], statusMismatch: [], missingWebhook: [], missingLedger: [], duplicateProviderReference: [], other: [] }; for (const item of items) { const type = String(item.type || item.kind || item.reason || 'other').replace(/[-_ ]+(.)/g, (_, char) => char.toUpperCase()); (groups[type] || groups.other).push(redact(clone(item))); } return { ok: plan.ok !== false, supported: true, provider: plan.provider || null, summary: plan.summary || Object.fromEntries(Object.entries(groups).map(([key,value]) => [key,value.length])), groups, raw: plan.includeRaw ? redact(clone(plan)) : undefined }; }
export default ReconciliationPlanner;
