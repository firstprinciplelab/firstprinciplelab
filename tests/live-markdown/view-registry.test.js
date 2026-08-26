'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultLiveViewRegistry } from '../../src/live/src/views/LiveViewRenderer.js';
import { LiveViewFormatRegistry } from '../../src/live/src/views/LiveViewFormatRegistry.js';


test('default registry exposes exactly the canonical Live formats', () => {
  const registry = createDefaultLiveViewRegistry({ production: false });
  assert.deepEqual(registry.list().map((entry) => entry.format), ['rnv', 'markdown', 'docs']);
  assert.equal(registry.resolve('md'), registry.resolve('markdown'));
  assert.equal(registry.resolve('documentation'), registry.resolve('docs'));
});


test('production registry is frozen after canonical adapter registration', () => {
  const registry = createDefaultLiveViewRegistry({ production: true });
  assert.equal(registry.frozen, true);
  assert.throws(
    () => registry.register('rnv', { async render() {} }),
    (error) => error?.code === 'LIVE_VIEW_FORMAT_FROZEN',
  );
});


test('duplicate policy is deterministic', () => {
  const registry = new LiveViewFormatRegistry({ duplicatePolicy: 'error' });
  registry.register('rnv', { async render() {} });
  assert.throws(
    () => registry.register('rnv', { async render() {} }),
    (error) => error?.code === 'LIVE_VIEW_FORMAT_DUPLICATE',
  );
});
