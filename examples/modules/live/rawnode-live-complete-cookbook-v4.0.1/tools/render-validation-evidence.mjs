#!/usr/bin/env node
'use strict';

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const summary = JSON.parse(await readFile(path.join(root, 'validation/summary.json'), 'utf8'));
const benchmarkRows = summary.benchmarks.results.map((entry) => `| \`${entry.name}\` | ${entry.iterations.toLocaleString('en-US')} | ${format(entry.durationMs)} | ${throughput(entry)} | ${format(entry.p50Ms)} | ${format(entry.p95Ms)} | ${format(entry.p99Ms)} |`);
const lines = [
  '# RawNode Live Cookbook Validation Evidence',
  '',
  '## Scope',
  '',
  `This evidence applies to \`${summary.package}\` version \`${summary.version}\`. It validates the self-contained copied RawNode Live v4.0.1 server/browser graphs, recommended package/import-map surfaces, progressive examples, both complete applications, declarations, documentation inventories, asset publication graph, and local benchmark harness.`,
  '',
  'It does **not** turn source, Node-test, fake-DOM, fake-Redis, or fake-cluster execution into native-browser, real-infrastructure, accessibility, multi-node, or production-capacity certification.',
  '',
  '## Executed validation',
  '',
  '| Gate | Result |',
  '|---|---:|',
  `| JavaScript syntax files | ${summary.syntax.files} passed |`,
  `| Relative-import files | ${summary.relativeImports.files} scanned |`,
  `| Relative imports | ${summary.relativeImports.imports} resolved |`,
  `| Active package/import-map aliases | ${summary.activeImports.results.length} imported |`,
  `| TypeScript NodeNext consumer | ${summary.types.skipped ? 'not executed; compiler unavailable' : 'passed'} |`,
  `| Public server exports inventoried | ${summary.api.serverExports} |`,
  `| Public browser exports inventoried | ${summary.api.browserExports} |`,
  `| Client-protocol exports inventoried | ${summary.api.clientProtocolExports} |`,
  `| Provider bindings inventoried | ${summary.api.providerBindings} |`,
  `| Application helpers inventoried | ${summary.api.applicationHelpers} |`,
  `| Browser globals inventoried | ${summary.api.browserGlobals} |`,
  `| Error codes mapped | ${summary.errors.codes} |`,
  `| Lifecycle events mapped | ${summary.events.unique} unique / ${summary.events.emissions} emission sites |`,
  `| Live commands mapped | ${summary.commands.count} |`,
  `| Import-map entries | ${summary.importMap.imports} parsed |`,
  `| Required import-map contracts | ${summary.importMap.required} passed |`,
  `| Simulated published browser modules | ${summary.assetPublication.modules} resolved |`,
  `| Handbook sections | ${summary.documentation.handbookSections} present |`,
  `| Example/application READMEs | ${summary.documentation.exampleReadmes} complete |`,
  `| Benchmark scenarios | ${summary.benchmarks.scenarios} recorded and schema-checked |`,
  `| Node tests | ${summary.tests.tests} |`,
  `| Passed | ${summary.tests.passed} |`,
  `| Failed | ${summary.tests.failed} |`,
  `| Skipped | ${summary.tests.skipped} |`,
  `| External npm dependencies | ${summary.externalDependencyCount} |`,
  '',
  'The exact machine-readable outputs are under [`validation/`](../validation/).',
  '',
  '## Active import verification',
  '',
  'The consumer check imported these exact recommended surfaces:',
  '',
  '```text',
  ...summary.activeImports.results.map((entry) => entry.specifier),
  '```',
  '',
  'The complete preserved Reactive source graph contains historical compatibility and lazy-loader examples. Package-wide relative-import validation therefore excludes that archive and tests the recommended active aliases directly instead of misclassifying every preserved historical path as a current entrypoint.',
  '',
  '## API and operations inventories',
  '',
  '- [`API-REFERENCE.md`](./API-REFERENCE.md) is checked against `validation/api-inventory.json`.',
  '- [`ERROR-MATRIX.md`](./ERROR-MATRIX.md) is checked against `validation/error-inventory.json`.',
  '- [`EVENTS.md`](./EVENTS.md) is checked against `validation/event-inventory.json`.',
  '- [`COMMANDS.md`](./COMMANDS.md) is checked against `validation/command-inventory.json`.',
  '',
  '## Recorded implementation benchmarks',
  '',
  `Environment: Node \`${summary.benchmarks.environment.node}\`, \`${summary.benchmarks.environment.platform}\` \`${summary.benchmarks.environment.arch}\`, ${summary.benchmarks.environment.cpuCount} logical CPUs exposed.`,
  '',
  '| Scenario | Iterations | Duration | Throughput | p50 | p95 | p99 |',
  '|---|---:|---:|---:|---:|---:|---:|',
  ...benchmarkRows,
  '',
  'These are implementation measurements from this machine and run. Fake-DOM, fake-Redis, fake-cluster, and no-network transport scenarios are labeled in `validation/benchmarks.json`. They are not cross-framework results and not production capacity claims.',
  '',
  '## Browser and infrastructure boundaries',
  '',
  '- Chromium, Firefox, Safari, mobile Safari, and mobile Chrome execution;',
  '- keyboard-only, screen-reader, reduced-motion, zoom, and high-contrast validation;',
  '- IME, `contenteditable`, selection, focus, and scroll stress cases in native browsers;',
  '- multi-hour mount/unmount/navigation/reconnect memory soak;',
  '- real Redis state, lock, Pub/Sub failure, recovery, and cluster fanout;',
  '- real RawMongo, Auth, Access, Session, Validator, and RawNode FS integration;',
  '- multi-process and multi-node ordering, duplicate suppression, fencing, and chaos tests;',
  '- deployment-specific TLS, proxy, origin, timeout, payload, capacity, and graceful-shutdown validation.',
  '',
  'Follow [`BROWSER-VALIDATION.md`](./BROWSER-VALIDATION.md), [`BENCHMARKING.md`](./BENCHMARKING.md), and [`PRODUCTION-OPERATIONS.md`](./PRODUCTION-OPERATIONS.md) before making a production certification claim.',
  '',
];
await writeFile(path.join(root, 'docs/VALIDATION-EVIDENCE.md'), `${lines.join('\n')}\n`);
process.stdout.write(`${JSON.stringify({ ok: true, output: 'docs/VALIDATION-EVIDENCE.md', gates: 25, benchmarks: summary.benchmarks.scenarios })}\n`);

function format(value) { return Number.isFinite(value) ? `${Number(value).toFixed(3)} ms` : '—'; }
function throughput(entry) {
  if (entry.name === 'stream-append-1000-rows' && Number.isFinite(entry.rowsPerSecond)) return `${entry.rowsPerSecond.toLocaleString('en-US')} rows/s`;
  if (!Number.isFinite(entry.opsPerSecond)) return '—';
  const unit = entry.name === 'server-action-batch-32' ? 'batches/s' : 'ops/s';
  return `${entry.opsPerSecond.toLocaleString('en-US')} ${unit}`;
}
