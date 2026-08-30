#!/usr/bin/env node
'use strict';

import { loadInstitutionalContext } from '../app/Identity/Runtime/contextLoader.js';
import bootInstitutionalRuntime from '../bootstrap/institutional.js';

const options = parse(process.argv.slice(2));
const apply = options.apply === true;
const reason = String(options.reason || (apply ? '' : 'Dry-run notification outbox retention inspection.')).trim();
if (apply && reason.length < 30) fail('Applied retention requires --reason with at least 30 characters.');

const context = await loadInstitutionalContext();
const runtime = await bootInstitutionalRuntime({ ...context, startNotificationWorker: false });
const actor = systemActor();
const csrf = runtime.notifications.csrf.issue(actor, 'notifications.retention', '*');
const result = await runtime.notifications.operations.runRetention(actor, { apply, reason, csrf });
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);

function parse(argv) {
  const output = {};
  for (let index = 0; index < argv.length; index++) {
    const item = argv[index];
    if (item === '--apply') { output.apply = true; continue; }
    if (!item.startsWith('--')) continue;
    output[item.slice(2)] = argv[index + 1];
    index++;
  }
  return output;
}
function systemActor() {
  return Object.freeze({
    id: process.env.FPL_NOTIFICATION_OPERATIONS_ACTOR_ID || 'notification-retention-cli',
    organizationId: process.env.FPL_ORGANIZATION_ID || 'first-principle-lab',
    isOwner: true,
    assertAuthenticated() { return true; },
    hasRole() { return true; },
    can() { return true; },
  });
}
function fail(message) { process.stderr.write(`${message}\n`); process.exit(2); }
