'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DocsDiagnostics } from '../../resources/assets/js/docs/diagnostics.js';
import { stableHeadingId } from '../../resources/assets/js/docs/toc.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('heading IDs are stable and collision-safe', () => {
  const used = new Set();
  assert.equal(stableHeadingId('Live Components', used), 'live-components');
  assert.equal(stableHeadingId('Live Components', used), 'live-components-2');
});

test('browser diagnostics are bounded and redact secrets', () => {
  const diagnostics = new DocsDiagnostics({ maxEvents: 32 });
  for (let index = 0; index < 80; index++) diagnostics.record('event', { index, token: 'secret' });
  const snapshot = diagnostics.snapshot();
  assert.equal(snapshot.events.length, 32);
  assert.equal(snapshot.events.at(-1).detail.token, '[redacted]');
  assert.equal(snapshot.counters.event, 80);
});


test('browser harness records memory, listeners, history, and optional screenshots', async () => {
  const source = await readFile(path.join(root, 'tools/docs-browser-harness.mjs'), 'utf8');
  assert.match(source, /Performance\.getMetrics/);
  assert.match(source, /DOMDebugger\.getEventListeners/);
  assert.match(source, /history\.back\(\)/);
  assert.match(source, /history\.forward\(\)/);
  assert.match(source, /Page\.captureScreenshot/);
  assert.match(source, /screenshots-dir/);
});
