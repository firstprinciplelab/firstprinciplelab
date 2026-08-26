#!/usr/bin/env node
'use strict';

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const report = JSON.parse(await readFile(path.join(root, 'validation/benchmarks.json'), 'utf8'));
const lines = [
  '# RawNode Live Benchmarking Guide',
  '',
  '## Principles',
  '',
  'Benchmarks must compare equivalent behavior, payloads, security, persistence, and deployment topology. An architectural preference is not a performance result. This package reports only its own source-verified implementation measurements; it makes no cross-framework or production-capacity claim.',
  '',
  '## Run the suite',
  '',
  '```bash',
  'node --expose-gc benchmarks/run.mjs',
  '',
  '# Record the result used by package validation',
  'node --expose-gc benchmarks/run.mjs > validation/benchmarks.json',
  '```',
  '',
  'The benchmark runner uses only Node core and the copied RawNode source graphs.',
  '',
  '## Environment',
  '',
  `- Node: \`${report.environment.node}\``,
  `- V8: \`${report.environment.v8}\``,
  `- Platform: \`${report.environment.platform} ${report.environment.release} ${report.environment.arch}\``,
  `- CPU: \`${report.environment.cpuModel}\``,
  `- Logical CPUs exposed: ${report.environment.cpuCount}`,
  `- GC exposed: ${report.environment.gcExposed ? 'yes' : 'no'}`,
  '',
  '## Methodology',
  '',
  `- Timer: ${report.methodology.timer}`,
  `- Maximum latency samples per scenario: ${report.methodology.latencySamplesPerScenario}`,
  `- Reported percentiles: ${report.methodology.percentiles.join(', ')}`,
  `- Warmup ceiling: ${report.methodology.warmupOperations} operations; one-shot cold scenarios are not warmed`,
  `- Memory: ${report.methodology.memory}`,
  `- Event loop: ${report.methodology.eventLoop}`,
  '',
  '## Recorded implementation results',
  '',
  '| Scenario | Layer | Iterations | Duration | Throughput | p50 | p95 | p99 |',
  '|---|---|---:|---:|---:|---:|---:|---:|',
  ...report.results.map((entry) => `| \`${entry.name}\` | ${entry.category} | ${formatInteger(entry.iterations)} | ${formatMs(entry.durationMs)} | ${formatThroughput(entry)} | ${formatMs(entry.p50Ms)} | ${formatMs(entry.p95Ms)} | ${formatMs(entry.p99Ms)} |`),
  '',
  '### Retained-memory estimates',
  '',
  '| Scenario | Units | Heap delta | Approximate bytes/unit | Network opened |',
  '|---|---:|---:|---:|---|',
  ...report.results.filter((entry) => Number.isFinite(entry.approximateBytesPerUnit)).map((entry) => `| \`${entry.name}\` | ${formatInteger(entry.iterations)} | ${formatBytes(entry.heapDeltaBytes)} | ${formatInteger(entry.approximateBytesPerUnit)} | ${entry.networkOpened === false ? 'no' : 'n/a'} |`),
  '',
  'Retained-memory values are approximate. V8 allocation strategy, process history, and whether `--expose-gc` is enabled materially affect them.',
  '',
  '## Scenario interpretation',
  '',
  '- `initial-server-render` is a one-shot signed Live component render.',
  '- `single-live-action` executes the complete in-process signed action path: verification, explicit exposure, scheduling, render, response, and updated signed state.',
  '- `server-action-batch-32` reports batches per second; its row includes `actionsPerBatch` and `totalActions` in the JSON evidence.',
  '- `stream-append-1000-rows` reports one 1,000-operation stream application; `rowsPerSecond` is available in the JSON evidence.',
  '- `patch-pipeline-orchestration-1000` measures sequencing, state capture/restore hooks, ownership scans, and lifecycle orchestration with a fake DOM and stub morph adapter. It is not a native-browser morph benchmark.',
  '- `redis-state-put-get-fake` validates the exact Redis command contract using the source-compatible in-memory FakeRedis. It excludes network and Redis server latency.',
  '- `cluster-fanout-fake-pubsub` validates envelope fanout and duplicate suppression on an in-process fake bus. It excludes process, network, and Redis Pub/Sub latency.',
  '- transport-memory scenarios create canonical RawSocketClient pool records without opening real sockets.',
  '',
  '## Validation boundaries',
  '',
  ...report.validationBoundaries.map((entry) => `- ${entry}`),
  '',
  '## Production benchmark matrix',
  '',
  'Before publishing capacity or comparative claims, measure:',
  '',
  '- initial SSR latency and response bytes under the deployed View compiler and cache profile;',
  '- end-to-end action round-trip p50/p95/p99 through TLS and the production proxy;',
  '- native DOM patch duration, long tasks, focus/selection preservation, and layout shift;',
  '- connected-client and component memory at steady state;',
  '- reconnect storms, acknowledgement expiry, and `outcomeUnknown` reconciliation;',
  '- scheduler queue saturation, timeouts, and cancellation;',
  '- real Redis state, locks, Pub/Sub, failover, and recovery;',
  '- multi-process and multi-node fanout, duplicate rate, ordering, and fencing;',
  '- upload negotiation/finalization and HTTP streaming throughput;',
  '- SDSPA navigation latency, asset reuse, head reconciliation, and accessibility announcements;',
  '- graceful shutdown under active actions, uploads, rooms, and cluster subscriptions.',
  '',
  'Use matched hardware, Node version, TLS, compression, state driver, connection count, payloads, security checks, and application behavior. Preserve raw data and exact command lines with every result.',
  '',
  'The machine-readable evidence is [`validation/benchmarks.json`](../validation/benchmarks.json).',
  '',
];
await writeFile(path.join(root, 'docs/BENCHMARKING.md'), `${lines.join('\n')}\n`);
process.stdout.write(`${JSON.stringify({ ok: true, output: 'docs/BENCHMARKING.md', scenarios: report.results.length })}\n`);

function formatInteger(value) { return Number.isFinite(value) ? Math.round(value).toLocaleString('en-US') : '—'; }
function formatMs(value) { return Number.isFinite(value) ? `${Number(value).toFixed(3)} ms` : '—'; }
function formatThroughput(entry) {
  if (entry.name === 'stream-append-1000-rows' && Number.isFinite(entry.rowsPerSecond)) return `${formatInteger(entry.rowsPerSecond)} rows/s`;
  if (!Number.isFinite(entry.opsPerSecond)) return '—';
  if (entry.name === 'server-action-batch-32') return `${formatInteger(entry.opsPerSecond)} batches/s`;
  return `${formatInteger(entry.opsPerSecond)} ops/s`;
}
function formatBytes(value) {
  if (!Number.isFinite(value)) return '—';
  if (Math.abs(value) < 1024) return `${Math.round(value)} B`;
  return `${(value / 1024).toFixed(2)} KiB`;
}
