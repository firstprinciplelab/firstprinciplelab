'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveBrowserControlPlane, installLiveBrowserPublicApi } from '../../resources/assets/js/live/browser/index.js';

test('browser control plane composes services without owning a transport', async () => {
  const plane = new LiveBrowserControlPlane({ engine: { config: { browser: {} }, ws: { capabilities: ['action-batching'] } } });
  assert.equal('ws' in plane, false);
  assert.equal(plane.supports('action-batching'), true);
  const RawNode = {};
  installLiveBrowserPublicApi(RawNode, plane);
  assert.equal(RawNode.Browser, plane);
  assert.equal(typeof RawNode.callOperation, 'function');
  assert.equal(typeof RawNode.browserStats, 'function');
  await plane.close();
});
