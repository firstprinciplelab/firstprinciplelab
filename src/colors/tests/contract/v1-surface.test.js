'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createColors } from '../../index.js';

const baseline = JSON.parse(await readFile(new URL('../fixtures/v1-public-manifest.json', import.meta.url), 'utf8'));

test('v1 public surface remains present and type-compatible', async () => {
  const colors = createColors();
  try {
    const comparison = colors.compatibility.compare(baseline);
    assert.equal(comparison.ok, true, JSON.stringify(comparison, null, 2));
    assert.deepEqual(comparison.missing, []);
    assert.deepEqual(comparison.changed, []);
  } finally {
    await colors.dispose();
  }
});

test('captured v1 behavioral probes remain stable', async () => {
  const colors = createColors();
  try {
    assert.equal(colors('plain', { forceLevel: 0 }), 'plain');
    assert.equal(colors.red('red', { forceLevel: 0 }), 'red');
    assert.equal(colors.bold.red('x', { forceLevel: 1 }), '\x1b[1m\x1b[91mx\x1b[39m\x1b[22m');
    assert.equal(typeof colors.rgb(1, 2, 3), 'function');
    assert.equal(typeof colors.progressBar, 'function');
    assert.equal(typeof colors.createProgressBar, 'function');
    assert.equal(typeof colors.spinner, 'function');
    assert.equal(typeof colors.dashboard, 'function');
    assert.deepEqual(Object.keys(colors.stats()), [
      'colors_apply_total',
      'colors_degrade_total',
      'colors_strip_bytes_total',
      'colors_visible_length_total',
      'colors_link_total',
      'colors_errors_total',
    ]);
    assert.equal(colors.explain(colors.bold.red).type, 'style');
  } finally {
    await colors.dispose();
  }
});

test('previous Proxy-invariant helper failures are repaired', async () => {
  const colors = createColors();
  try {
    assert.doesNotThrow(() => colors.inline);
    assert.doesNotThrow(() => colors.colorFunctions);
    assert.doesNotThrow(() => colors.fns);
    assert.equal(typeof colors.inline, 'function');
    assert.equal(typeof colors.colorFunctions, 'object');
  } finally {
    await colors.dispose();
  }
});
