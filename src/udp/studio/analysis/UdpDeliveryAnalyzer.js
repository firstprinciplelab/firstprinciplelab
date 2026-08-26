'use strict';
export class UdpDeliveryAnalyzer {
  analyze(registry, context = {}) {
    const issues = [];
    const strict = context.strict === true;
    for (const entry of registry.all()) {
      if (!['command','query','datagram'].includes(entry.kind)) continue;
      if (entry.delivery === 'best-effort' && entry.mutates) issues.push({ code:'UDP_MUTATION_BEST_EFFORT', severity:strict?'error':'warning', definition:entry.id, message:`Mutating UDP operation [${entry.id}] uses best-effort delivery.` });
      if (entry.delivery === 'durable-after-admission' && entry.durability?.enabled !== true) issues.push({ code:'UDP_DURABLE_DELIVERY_UNCONFIGURED', severity:'error', definition:entry.id, message:`UDP operation [${entry.id}] declares durable delivery without durability.` });
      if (entry.response === 'required' && entry.correlation === 'none') issues.push({ code:'UDP_RESPONSE_CORRELATION_MISSING', severity:'error', definition:entry.id, message:`UDP operation [${entry.id}] requires a response without correlation.` });
      if (entry.mutates && entry.idempotency?.enabled !== true) issues.push({ code:'UDP_OUTCOME_UNKNOWN_UNSAFE', severity:strict?'error':'warning', definition:entry.id, message:`UDP operation [${entry.id}] cannot safely recover from outcome-unknown failures.` });
      if (entry.recovery?.retryOutcomeUnknown === true && entry.idempotency?.enabled !== true) issues.push({ code:'UDP_OUTCOME_UNKNOWN_RETRY_UNSAFE', severity:'error', definition:entry.id, message:`UDP operation [${entry.id}] retries outcome-unknown failures without idempotency.` });
    }
    return { ok: !issues.some((entry) => entry.severity === 'error'), issues };
  }
}
export default UdpDeliveryAnalyzer;
