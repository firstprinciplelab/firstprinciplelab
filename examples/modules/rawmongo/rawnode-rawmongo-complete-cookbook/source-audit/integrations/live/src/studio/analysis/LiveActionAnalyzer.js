'use strict';
import { freeze } from '../support/index.js';

export class LiveActionAnalyzer {
  analyze(definition) {
    const findings = [];
    const actions = [];
    for (const [name, policy] of Object.entries(definition.actions || {})) {
      const normalized = policy && typeof policy === 'object' ? policy : {};
      const item = {
        name,
        exposed: normalized.exposed !== false,
        timeoutMs: normalized.timeoutMs || null,
        idempotent: normalized.idempotent === true,
        middleware: [...(normalized.middleware || [])],
        validation: normalized.validation || normalized.rules || null,
        concurrencyKey: normalized.concurrencyKey || 'component',
      };
      actions.push(freeze(item));
      if (!item.exposed) findings.push({ level: 'warning', code: 'action_not_exposed', action: name });
      if (!item.timeoutMs) findings.push({ level: 'info', code: 'action_default_timeout', action: name });
    }
    if (definition.security?.explicitActions && actions.length === 0) {
      findings.push({ level: 'info', code: 'no_actions_declared' });
    }
    return freeze({ actions, findings });
  }
}
export default LiveActionAnalyzer;
