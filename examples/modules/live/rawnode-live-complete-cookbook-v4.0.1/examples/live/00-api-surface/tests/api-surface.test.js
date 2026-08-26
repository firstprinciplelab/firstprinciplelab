'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Live from '#live';
import * as Browser from '#rawnode-live/browser';
test('public server and browser surfaces are importable without starting transports', () => {
  assert.equal(Live.LIVE_PROTOCOL_VERSION, 3);
  assert.equal(Browser.RAWNODE_LIVE_BROWSER_VERSION, '4.0.0');
  assert.equal(typeof Live.LiveRuntime, 'function');
  assert.equal(typeof Browser.LiveBrowserControlPlane, 'function');
});
