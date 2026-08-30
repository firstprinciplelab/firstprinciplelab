'use strict';

import { deepFreeze } from '../Support/canonical.js';

const SEVERITY_WEIGHT = Object.freeze({ info: 0, warning: 1, critical: 2 });

export class OutboxHealthPolicy {
  constructor(options = {}) {
    this.options = Object.freeze({
      workerStaleMs: Math.max(1_000, Number(options.workerStaleMs) || 45_000),
      pendingWarning: Math.max(0, Number(options.pendingWarning) || 100),
      pendingCritical: Math.max(0, Number(options.pendingCritical) || 1_000),
      pendingAgeWarningMs: Math.max(0, Number(options.pendingAgeWarningMs) || 60_000),
      pendingAgeCriticalMs: Math.max(0, Number(options.pendingAgeCriticalMs) || 10 * 60_000),
      deadLetterWarning: Math.max(0, Number(options.deadLetterWarning) || 1),
      deadLetterCritical: Math.max(0, Number(options.deadLetterCritical) || 25),
      stalledWarning: Math.max(0, Number(options.stalledWarning) || 1),
      stalledCritical: Math.max(0, Number(options.stalledCritical) || 10),
    });
  }

  evaluate(input = {}) {
    const alerts = [];
    const workers = input.workers || [];
    const now = Number(input.now || Date.now());
    const active = workers.filter((worker) => worker.state === 'running' && now - Date.parse(worker.heartbeatAt || 0) <= this.options.workerStaleMs);
    const stale = workers.filter((worker) => worker.state === 'running' && now - Date.parse(worker.heartbeatAt || 0) > this.options.workerStaleMs);
    if (!active.length) alerts.push(alert('NOTIFICATION_WORKER_UNAVAILABLE', 'critical', 'No active notification worker heartbeat is available.', { workers: workers.length }));
    if (stale.length) alerts.push(alert('NOTIFICATION_WORKER_STALE', 'critical', 'One or more notification workers have stale heartbeats.', { workers: stale.map((worker) => worker.owner) }));

    for (const source of input.sources || []) {
      const states = normalizedStates(source.states || {});
      const pending = (states.pending || 0) + (states.retry || 0);
      threshold(alerts, 'NOTIFICATION_OUTBOX_PENDING_DEPTH', pending, this.options.pendingWarning, this.options.pendingCritical, source.id);
      threshold(alerts, 'NOTIFICATION_OUTBOX_PENDING_AGE', Number(source.oldestPendingAgeMs || 0), this.options.pendingAgeWarningMs, this.options.pendingAgeCriticalMs, source.id, 'ms');
      threshold(alerts, 'NOTIFICATION_OUTBOX_DEAD_LETTERS', states['dead-letter'] || 0, this.options.deadLetterWarning, this.options.deadLetterCritical, source.id);
      threshold(alerts, 'NOTIFICATION_OUTBOX_STALLED_LEASES', Number(source.expiredLeases || 0), this.options.stalledWarning, this.options.stalledCritical, source.id);
    }

    const worst = alerts.reduce((value, item) => Math.max(value, SEVERITY_WEIGHT[item.severity] || 0), 0);
    return deepFreeze({
      status: worst >= 2 ? 'UNHEALTHY' : worst === 1 ? 'DEGRADED' : 'HEALTHY',
      activeWorkers: active.length,
      staleWorkers: stale.length,
      alerts,
    });
  }
}

function normalizedStates(input) {
  const output = {};
  for (const [key, value] of Object.entries(input || {})) output[String(key).toLowerCase().replace(/_/g, '-')] = Number(value) || 0;
  return output;
}
function threshold(alerts, code, value, warning, critical, source, unit = 'records') {
  if (critical > 0 && value >= critical) alerts.push(alert(code, 'critical', `${source} exceeded the critical ${code.toLowerCase()} threshold.`, { source, value, threshold: critical, unit }));
  else if (warning > 0 && value >= warning) alerts.push(alert(code, 'warning', `${source} exceeded the warning ${code.toLowerCase()} threshold.`, { source, value, threshold: warning, unit }));
}
function alert(code, severity, message, details) { return deepFreeze({ code, severity, message, details: { ...details } }); }

export default OutboxHealthPolicy;
