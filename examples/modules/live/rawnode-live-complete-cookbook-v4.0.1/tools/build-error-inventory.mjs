#!/usr/bin/env node
'use strict';

import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const scanRoots = [
  'vendor/rawnode-live/server/src',
  'vendor/app/resources/assets/js/live',
];
const files = [];
for (const scanRoot of scanRoots) await walk(path.join(root, scanRoot), files);
files.push(path.join(root, 'reference/browser/live.js'));
files.push(path.join(root, 'reference/browser/rawnode-live-page.js'));

const byCode = new Map();
const tokenExpression = /['"](LIVE_[A-Z0-9_]+)['"]/g;
const errorContext = /\b(code|error|throw|reject|fail|timeout|cancel|invalid|denied|required|missing|limit|closed|conflict|unsafe|unknown|not_found|not_allowed|not_exposed|unsupported|expired|overflow|aborted|shutdown)\b/i;

for (const file of files) {
  const source = await readFile(file, 'utf8');
  for (const match of source.matchAll(tokenExpression)) {
    const context = source.slice(Math.max(0, match.index - 180), Math.min(source.length, match.index + match[0].length + 180));
    if (!errorContext.test(context)) continue;
    const code = match[1];
    const record = byCode.get(code) || { code, subsystem: subsystem(code), sources: new Set() };
    record.sources.add(path.relative(root, file).split(path.sep).join('/'));
    byCode.set(code, record);
  }
}

const errors = Array.from(byCode.values(), (record) => ({
  code: record.code,
  subsystem: record.subsystem,
  recoveryClass: recovery(record.code),
  sources: Array.from(record.sources).sort(),
})).sort((left, right) => left.code.localeCompare(right.code));

const inventory = { schemaVersion: 1, count: errors.length, errors };
const output = path.join(root, 'validation/error-inventory.json');
await writeFile(output, `${JSON.stringify(inventory, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ ok: true, output: path.relative(root, output), count: errors.length })}\n`);

async function walk(directory, output) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && entry.name.endsWith('.js')) output.push(absolute);
  }
}

function subsystem(code) {
  const remainder = code.replace(/^LIVE_/, '');
  const first = remainder.split('_')[0] || 'CORE';
  const map = { BATCHER: 'BATCH', IDEMPOTENCY: 'OPERATION', DELIVERY: 'OPERATION', REVISION: 'STATE', CHECKSUM: 'SECURITY', SECRET: 'SECURITY', PAYLOAD: 'SECURITY', PATH: 'SECURITY', QUEUE: 'SCHEDULER', SEND: 'TRANSPORT', ROUTER: 'PROTOCOL', SHUTDOWN: 'LIFECYCLE', ERROR: 'CORE', EVENT: 'COMPONENT' };
  return map[first] || first;
}

function recovery(code) {
  if (/(DENIED|NOT_ALLOWED|NOT_EXPOSED|AUTH|ABILITY|UNSAFE|ORIGIN|PROTOCOL)$/.test(code)) return 'do-not-retry-unchanged';
  if (/(LIMIT|TOO_LARGE|TOO_DEEP|TOO_MANY|COUNT_LIMIT|SIZE_LIMIT|QUEUE_FULL)$/.test(code)) return 'reduce-or-reconfigure';
  if (/(REVISION_CONFLICT|OPERATION_CONFLICT|IDEMPOTENCY_KEY_REUSED|STALE)/.test(code)) return 'reconcile-canonical-state';
  if (/(TIMEOUT|NETWORK_ERROR|SEND_REJECTED|TRANSFER_FAILED|NEGOTIATE_FAILED|FINALIZE_FAILED|NAV_FAILED|ACTION_FAILED)/.test(code)) return 'inspect-delivery-before-retry';
  if (/(CANCELLED|SHUTDOWN)$/.test(code)) return 'terminal';
  if (/(CLOSED|MANAGER_CLOSED|PIPELINE_CLOSED|REGISTRY_CLOSED|EXECUTOR_CLOSED)/.test(code)) return 'restart-or-create-fresh-scope';
  if (/(NOT_FOUND|UNKNOWN|MISSING|REQUIRED|INVALID|EMPTY|UNSUPPORTED)/.test(code)) return 'correct-request-or-configuration';
  return 'inspect-source-and-operation-state';
}
