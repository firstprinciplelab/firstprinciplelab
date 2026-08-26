'use strict';

function number(value, fallback = 0) {
  const result = Number(value);
  return Number.isFinite(result) && result >= 0 ? result : fallback;
}

function serverPlan(config = {}) {
  const sessions = number(config.session?.maxSessions ?? config.maxSessions);
  const pending = number(config.peer?.maxPending);
  const queue = number(config.peer?.maxQueue);
  const messageBytes = number(config.peer?.maxMessageSize ?? config.limits?.maxPayloadBytes);
  const reassemblyBuckets = number(config.peer?.maxReassemblyBuckets);
  const reassemblyBytes = number(config.peer?.maxReassemblyBytes);
  const outboxItems = number(config.client?.outbox?.maxItems);
  const outboxBytes = number(config.client?.outbox?.maxBytes);
  const memoryBudgetBytes = number(config.limits?.memoryBudgetBytes ?? config.memoryBudgetBytes);

  return {
    sessions,
    pendingPerPeer: pending,
    queuePerPeer: queue,
    messageBytes,
    potentialPendingMessages: sessions * pending,
    potentialQueuedMessages: sessions * queue,
    theoreticalReliableBytes: sessions * (pending + queue) * messageBytes,
    theoreticalReassemblyBytes: sessions * reassemblyBuckets * reassemblyBytes,
    clientOutboxItems: outboxItems,
    clientOutboxBytes: outboxBytes,
    memoryBudgetBytes,
    bounded: sessions > 0
      && pending > 0
      && queue > 0
      && messageBytes > 0
      && memoryBudgetBytes > 0,
  };
}

export class UdpCapacityPlanner {
  plan(settings = {}) {
    const servers = settings.servers || {};
    const plans = Object.fromEntries(
      Object.entries(servers).map(([name, config]) => [name, serverPlan(config)]),
    );

    /* Compatibility with a single flattened server policy used by early drafts. */
    if (!Object.keys(plans).length && (settings.server || settings.flow)) {
      const connections = number(settings.server?.maxConnections);
      const queueBytes = number(settings.flow?.maxQueueBytesPerSocket);
      const ingressBytes = number(settings.flow?.maxIngressBytesPerSocket);
      return {
        servers: {},
        connections,
        maximumBufferedBytes: connections * (queueBytes + ingressBytes),
        bounded: connections > 0 && queueBytes > 0 && ingressBytes > 0,
      };
    }

    const totals = Object.values(plans).reduce((result, plan) => {
      result.sessions += plan.sessions;
      result.theoreticalReliableBytes += plan.theoreticalReliableBytes;
      result.theoreticalReassemblyBytes += plan.theoreticalReassemblyBytes;
      result.memoryBudgetBytes += plan.memoryBudgetBytes;
      return result;
    }, {
      sessions: 0,
      theoreticalReliableBytes: 0,
      theoreticalReassemblyBytes: 0,
      memoryBudgetBytes: 0,
    });

    return {
      servers: plans,
      totals,
      bounded: Object.values(plans).every((plan) => plan.bounded),
    };
  }
}

export default UdpCapacityPlanner;
