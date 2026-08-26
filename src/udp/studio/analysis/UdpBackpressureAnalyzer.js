'use strict';
export class UdpBackpressureAnalyzer {
  analyze(registry, context = {}) {
    const issues = [];
    for (const entry of registry.all()) {
      if (!['datagram','command','query','event','broadcast'].includes(entry.kind)) continue;
      const strategy = entry.overflow?.strategy || 'inherit';
      if (entry.mutates && ['drop-volatile','drop-oldest-volatile','coalesce'].includes(strategy)) issues.push({ code:'UDP_MUTATION_DROP_POLICY', severity:'error', definition:entry.id, message:`Mutating UDP operation [${entry.id}] uses a lossy overflow strategy.` });
      if (strategy === 'defer-to-durable-channel' && entry.durability?.enabled !== true) issues.push({ code:'UDP_OVERFLOW_DURABILITY_MISSING', severity:'error', definition:entry.id, message:`UDP operation [${entry.id}] defers overflow to durability but durability is disabled.` });
      if (strategy === 'coalesce' && !entry.overflow?.coalesceKey) issues.push({ code:'UDP_COALESCE_KEY_MISSING', severity:'error', definition:entry.id, message:`UDP operation [${entry.id}] coalesces without a coalesce key.` });
    }
    for (const [name, cfg] of Object.entries(context.providerSettings?.servers || {})) {
      if ((cfg.peer?.maxPending || 0) <= 0 || (cfg.peer?.maxQueue || 0) <= 0) issues.push({ code:'UDP_PROVIDER_QUEUE_UNBOUNDED', severity:'error', server:name, message:'UDP reliable-peer pending and queue limits must be bounded.' });
      if ((cfg.client?.outbox?.maxItems || 0) <= 0 || (cfg.client?.outbox?.maxBytes || 0) <= 0) issues.push({ code:'UDP_CLIENT_OUTBOX_UNBOUNDED', severity:'error', server:name, message:'UDP client pre-connect outbox must be item- and byte-bounded.' });
      if ((cfg.limits?.memoryBudgetBytes || 0) <= 0) issues.push({ code:'UDP_MEMORY_BUDGET_UNBOUNDED', severity:'error', server:name, message:'UDP global memory budget must be bounded.' });
    }
    return { ok: !issues.some((entry) => entry.severity === 'error'), issues };
  }
}
export default UdpBackpressureAnalyzer;
