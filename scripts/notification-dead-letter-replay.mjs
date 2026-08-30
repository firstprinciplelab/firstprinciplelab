#!/usr/bin/env node
'use strict';

import { loadInstitutionalContext } from '../app/Identity/Runtime/contextLoader.js';
import bootInstitutionalRuntime from '../bootstrap/institutional.js';

const options = parse(process.argv.slice(2));
if (!options.source || !options.id || !options.reason) fail('Usage: node scripts/notification-dead-letter-replay.mjs --source <source> --id <record> --reason <text> --apply');
if (options.apply !== true) fail('Replay is destructive operational work and requires --apply.');
if (String(options.reason).trim().length < 30) fail('Replay reason must contain at least 30 characters.');

const context = await loadInstitutionalContext();
const runtime = await bootInstitutionalRuntime({ ...context, startNotificationWorker: false });
const actor = systemActor();
const source = runtime.notifications.sources.get(options.source);
if (!source) fail(`Unknown outbox source '${options.source}'.`);
const current = await source.get(options.id);
if (!current) fail(`Outbox record '${options.id}' was not found.`);
const csrf = runtime.notifications.csrf.issue(actor, 'notifications.dead-letter.replay', `${options.source}:${options.id}:${current.updatedAt || ''}`);
const result = await runtime.notifications.operations.replay(actor, {
  source: options.source,
  recordId: options.id,
  reason: options.reason,
  expectedUpdatedAt: current.updatedAt,
  csrf,
  requestId: options.requestId || null,
  correlationId: options.correlationId || null,
});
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
    id: process.env.FPL_NOTIFICATION_OPERATIONS_ACTOR_ID || 'notification-operations-cli',
    organizationId: process.env.FPL_ORGANIZATION_ID || 'first-principle-lab',
    isOwner: true,
    assertAuthenticated() { return true; },
    hasRole() { return true; },
    can() { return true; },
  });
}
function fail(message) { process.stderr.write(`${message}\n`); process.exit(2); }
