#!/usr/bin/env node
'use strict';

import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const report = JSON.parse(await readFile(path.join(root, 'validation/benchmarks.json'), 'utf8'));
const required = [
  'initial-server-render',
  'warm-server-render',
  'signed-snapshot-create-and-sign',
  'signed-snapshot-verify',
  'protocol-normalize',
  'operation-ledger-admit',
  'action-scheduler-5000',
  'single-live-action',
  'sequential-live-actions-100',
  'concurrent-independent-components-100',
  'server-action-batch-32',
  'browser-request-bundler',
  'stream-append-1000-rows',
  'patch-pipeline-orchestration-1000',
  'component-discovery-1000',
  'safe-browser-command-execution',
  'memory-state-put-get',
  'redis-state-put-get-fake',
  'room-signal-broadcast',
  'cluster-fanout-fake-pubsub',
  'resume-token-issue-resolve',
  'memory-per-mounted-component',
  'memory-per-shared-transport-owner',
  'memory-per-unique-transport-record',
];
const names = new Set((report.results || []).map((entry) => entry.name));
const missing = required.filter((name) => !names.has(name));
const malformed = (report.results || []).filter((entry) => {
  return !entry.name || !Number.isFinite(entry.iterations) || !Number.isFinite(entry.durationMs) || entry.durationMs < 0;
});
const boundaries = Array.isArray(report.validationBoundaries) ? report.validationBoundaries : [];
if (missing.length || malformed.length || boundaries.length < 4 || report.schemaVersion !== 2) {
  process.stderr.write(`${JSON.stringify({ ok: false, missing, malformed, boundaryCount: boundaries.length, schemaVersion: report.schemaVersion }, null, 2)}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`${JSON.stringify({ ok: true, scenarios: report.results.length, required: required.length, boundaries: boundaries.length })}\n`);
}
