#!/usr/bin/env node
'use strict';

import { loadInstitutionalContext } from '../app/Identity/Runtime/contextLoader.js';
import bootInstitutionalRuntime from '../bootstrap/institutional.js';

const context = await loadInstitutionalContext();
const runtime = await bootInstitutionalRuntime({ ...context, startNotificationWorker: false });
const actor = systemActor();
const health = await runtime.notifications.operations.health(actor);
process.stdout.write(`${JSON.stringify(health, null, 2)}\n`);
if (health.status === 'UNHEALTHY') process.exitCode = 2;
else if (health.status === 'DEGRADED') process.exitCode = 1;

function systemActor() {
  return Object.freeze({
    id: process.env.FPL_NOTIFICATION_OPERATIONS_ACTOR_ID || 'notification-operations-health',
    organizationId: process.env.FPL_ORGANIZATION_ID || 'first-principle-lab',
    isOwner: true,
    assertAuthenticated() { return true; },
    hasRole() { return true; },
    can() { return true; },
  });
}
