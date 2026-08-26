#!/usr/bin/env node
'use strict';

const imports = Object.freeze([
  ['#live', ['LiveComponent', 'LiveRuntime', 'LiveProtocolRouter']],
  ['#rawnode-live/browser', ['LiveBrowserControlPlane']],
  ['#rawnode-live-protocol', ['createOperationId']],
  ['#ws', ['RawSocketClient']],
  ['#reactivity', ['signal', 'effect']],
  ['#dom', []],
  ['#domx', []],
  ['#directives', ['applyDirectivesTree']],
  ['#create-cache', []],
  ['#cache-observer', []],
  ['#offline-queue', []],
  ['#persistenceidb', []],
  ['#reactive-live-dom', ['createLiveDomAdapter']],
  ['#reactive/live', []],
  ['#live-testing/LiveTestCase.js', ['LiveTestCase']],
]);

const results = [];
for (const [specifier, expected] of imports) {
  try {
    const module = await import(specifier);
    const missing = expected.filter((name) => !(name in module));
    if (missing.length) throw new Error(`Missing exports: ${missing.join(', ')}`);
    results.push({ specifier, ok: true, exports: Object.keys(module).length });
  } catch (error) {
    results.push({ specifier, ok: false, error: error?.message || String(error) });
  }
}

const failed = results.filter((entry) => !entry.ok);
if (failed.length) {
  process.stderr.write(`${JSON.stringify({ ok: false, results }, null, 2)}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`${JSON.stringify({ ok: true, results }, null, 2)}\n`);
}
