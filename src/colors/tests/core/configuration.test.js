'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { ColorsConfiguration } from '../../src/foundation/ColorsConfiguration.js';

const fakeStream = { write() { return true; }, isTTY: false };

test('configuration profiles normalize security and optimization defaults', () => {
  const safe = new ColorsConfiguration({ stream: fakeStream, profile: 'safe' });
  assert.equal(safe.get('security.mode'), 'safe');
  assert.equal(safe.get('optimizePipelines'), true);

  const strict = new ColorsConfiguration({ stream: fakeStream, profile: 'strict', security: { mode: 'compat' } });
  assert.equal(strict.get('security.mode'), 'strict');
  assert.equal(strict.get('optimizePipelines'), true);
});

test('configuration rejects invalid bounded and enum values', () => {
  assert.throws(
    () => new ColorsConfiguration({ stream: fakeStream, forcedLevel: 4 }),
    (error) => error?.code === 'COLORS_CONFIGURATION_RANGE',
  );
  assert.throws(
    () => new ColorsConfiguration({ stream: fakeStream, terminal: { maxPendingItems: 0 } }),
    /terminal\.maxPendingItems/,
  );
  assert.throws(
    () => new ColorsConfiguration({ stream: fakeStream, plugins: { duplicate: 'silently-overwrite' } }),
    /plugin duplicate policy/i,
  );
});

test('configuration snapshots redact stream identity and remain immutable', () => {
  const config = new ColorsConfiguration({ stream: fakeStream });
  assert.equal(Object.isFrozen(config.value), true);
  assert.deepEqual(config.toJSON().stream, { isTTY: false, columns: undefined, rows: undefined });
  assert.throws(() => { config.value.terminal.fps = 1; }, TypeError);
});
