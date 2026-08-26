'use strict';
export default class ChatSloRegistry {
  constructor(options = {}) {
    this.metrics = options.metrics || null;
    this.targets = Object.freeze({
      acknowledgementP95Ms: Number(options.acknowledgementP95Ms) || 500,
      databaseP95Ms: Number(options.databaseP95Ms) || 250,
      routeErrorRate: Number(options.routeErrorRate) || 0.01,
      deliveryBacklog: Number(options.deliveryBacklog) || 1_000,
    });
  }
  evaluate(extra = {}) {
    const metrics = this.metrics?.snapshot?.() || {};
    const accepted = Number(metrics.counters?.messagesAccepted || 0);
    const rejected = Number(metrics.counters?.messagesRejected || 0);
    const errors = Number(metrics.counters?.routeErrors || 0);
    const total = Math.max(1, accepted + rejected);
    const values = {
      acknowledgementP95Ms: Number(metrics.latency?.acknowledgementMs?.p95 || 0),
      databaseP95Ms: Number(metrics.latency?.databaseMs?.p95 || 0),
      routeErrorRate: errors / total,
      deliveryBacklog: Number(extra.deliveryBacklog || 0),
    };
    const checks = Object.freeze({
      acknowledgement: values.acknowledgementP95Ms <= this.targets.acknowledgementP95Ms,
      database: values.databaseP95Ms <= this.targets.databaseP95Ms,
      routeErrors: values.routeErrorRate <= this.targets.routeErrorRate,
      deliveryBacklog: values.deliveryBacklog <= this.targets.deliveryBacklog,
    });
    return Object.freeze({ ok: Object.values(checks).every(Boolean), targets: this.targets, values: Object.freeze(values), checks, at: Date.now() });
  }
}
