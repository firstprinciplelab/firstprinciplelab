#!/usr/bin/env node
'use strict';

import { loadInstitutionalContext } from '../app/Identity/Runtime/contextLoader.js';
import bootInstitutionalRuntime from '../bootstrap/institutional.js';

const context = await loadInstitutionalContext();
const runtime = await bootInstitutionalRuntime({ ...context, startNotificationWorker: false });
const notifications = runtime.notifications;
const snapshot = await notifications.snapshot();
const health = await notifications.operations.health(systemActor());
const issues = [];
const warnings = [];

if (snapshot.production && snapshot.driver !== 'rawmongo') {
  issues.push('Production notification persistence is not RawMongo.');
}
if (!snapshot.sources.sources.length) issues.push('No durable outbox source is registered.');
if (!snapshot.channels.channels.some((channel) => channel.name === 'in-app' && channel.bound)) {
  issues.push('The required durable in-app channel is not bound.');
}
if (snapshot.worker.config.heartbeatMs >= snapshot.worker.config.leaseMs && snapshot.worker.config.heartbeatMs > 0) {
  issues.push('Worker claim-renewal heartbeat must be shorter than its claim lease.');
}
if (snapshot.worker.config.health?.enabled === false) warnings.push('Durable worker-heartbeat persistence is disabled.');
if (snapshot.production && snapshot.worker.config.health?.required !== true) {
  issues.push('Production notification worker health persistence is not required.');
}
if (snapshot.repository.workers == null) warnings.push('Notification repository diagnostics do not expose worker-heartbeat storage.');
if (snapshot.repository.operationsAudit == null) warnings.push('Notification repository diagnostics do not expose operations-audit storage.');
if (!notifications.operations || typeof notifications.operations.health !== 'function') {
  issues.push('Notification operations service is unavailable.');
}
if (health.status === 'UNHEALTHY') issues.push('Notification worker/outbox health is currently UNHEALTHY.');
else if (health.status === 'DEGRADED') warnings.push('Notification worker/outbox health is currently DEGRADED.');
if (notifications.config.operations?.retention?.allowDeadLetterPurge === true) {
  warnings.push('Dead-letter purging is enabled and requires explicit governance approval.');
}
if (Number(notifications.config.operations?.replay?.maxReplays || 0) < 1) {
  issues.push('Dead-letter replay maximum must be at least one.');
}

const result = {
  ok: issues.length === 0,
  status: issues.length ? 'FAIL' : warnings.length ? 'WARN' : 'PASS',
  issues,
  warnings,
  health,
  snapshot,
};
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
if (issues.length) process.exitCode = 2;
else if (warnings.length) process.exitCode = 1;

function systemActor() {
  return Object.freeze({
    id: process.env.FPL_NOTIFICATION_OPERATIONS_ACTOR_ID || 'notification-worker-doctor',
    organizationId: process.env.FPL_ORGANIZATION_ID || 'first-principle-lab',
    isOwner: true,
    assertAuthenticated() { return true; },
    hasRole() { return true; },
    can() { return true; },
  });
}
