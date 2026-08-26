'use strict';

import { versionsCompatible } from '../support/safe.js';

export class ContractCompatibilityAnalyzer {
  analyze(previous, next, options = {}) {
    const policy = options.policy || 'major';
    const issues = [];
    const before = normalize(previous); const after = normalize(next);
    for (const [serviceName, service] of before) {
      const candidate = after.get(serviceName);
      if (!candidate) { issues.push({ level: 'error', code: 'SERVICE_REMOVED', service: serviceName }); continue; }
      if (!versionsCompatible(service.version, candidate.version, policy)) issues.push({ level: 'error', code: 'SERVICE_VERSION_INCOMPATIBLE', service: serviceName, previous: service.version, next: candidate.version });
      const previousOperations = new Map(Object.entries(service.operations || {}));
      const nextOperations = new Map(Object.entries(candidate.operations || {}));
      for (const [operationName, operation] of previousOperations) {
        const replacement = nextOperations.get(operationName);
        if (!replacement) { issues.push({ level: 'error', code: 'OPERATION_REMOVED', service: serviceName, operation: operationName }); continue; }
        if (operation.kind !== replacement.kind) issues.push({ level: 'error', code: 'OPERATION_KIND_CHANGED', service: serviceName, operation: operationName, previous: operation.kind, next: replacement.kind });
        if (operation.idempotent === true && replacement.idempotent !== true) issues.push({ level: 'error', code: 'OPERATION_IDEMPOTENCY_WEAKENED', service: serviceName, operation: operationName });
        const removedTransports = (operation.transports || []).filter((transport) => !(replacement.transports || []).includes(transport));
        if (removedTransports.length) issues.push({ level: 'warning', code: 'OPERATION_TRANSPORT_REMOVED', service: serviceName, operation: operationName, transports: removedTransports });
      }
    }
    const breaking = issues.filter((issue) => issue.level === 'error');
    const warnings = issues.filter((issue) => issue.level === 'warning');
    return { ok: breaking.length === 0, compatible: breaking.length === 0, issues, breaking, warnings };
  }
}
function normalize(input) {
  if (!input) return new Map();
  const source = input?.toJSON && input?.name
    ? [input.toJSON()]
    : Array.isArray(input)
      ? input.map((entry) => entry?.toJSON?.() || entry)
      : input?.services || input?.manifest?.services || input?.contracts?.services || [];
  return new Map(source.map((service) => [service.name, service?.toJSON?.() || service]));
}
export default ContractCompatibilityAnalyzer;
