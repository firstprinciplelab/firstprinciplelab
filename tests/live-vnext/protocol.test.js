'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIVE_PROTOCOL_VERSION,
  LIVE_DELIVERY_STATE,
  LIVE_PACKET,
  normalizeLivePacket,
  negotiateLiveProtocol,
  protocolManifest,
} from '../../src/live/src/protocol/LiveProtocol.js';

test('protocol v3 negotiates the highest mutual version and preserves tuple v1', () => {
  const tuple = normalizeLivePacket(['live_action', { action: 'save' }]);
  assert.equal(tuple.protocolVersion, 1);
  assert.equal(tuple.type, LIVE_PACKET.LIVE_ACTION);

  const negotiated = negotiateLiveProtocol({
    supportedVersions: [2, 3],
    capabilities: ['delivery-states', 'resume', 'action-batching', 'browser-control-plane', 'not-a-server-capability'],
  });
  assert.equal(negotiated.protocolVersion, 3);
  assert.deepEqual([...negotiated.capabilities].sort(), ['action-batching', 'browser-control-plane', 'delivery-states', 'resume']);
});

test('protocol manifest states honest delivery semantics', () => {
  const manifest = protocolManifest();
  assert.equal(manifest.version, LIVE_PROTOCOL_VERSION);
  assert.equal(manifest.semantics.delivery, 'at-least-once');
  assert.equal(manifest.semantics.exactlyOnce, false);
  assert.ok(manifest.deliveryStates.includes(LIVE_DELIVERY_STATE.OUTCOME_UNKNOWN));
});

test('protocol negotiation fails when there is no common version', () => {
  assert.throws(
    () => negotiateLiveProtocol({ supportedVersions: [99] }),
    (error) => error?.code === 'LIVE_PROTOCOL_NEGOTIATION_FAILED' && error?.status === 426,
  );
});

test('protocol v3 advertises additive v4 browser capabilities and live_batch packets', () => {
  const manifest = protocolManifest();
  assert.equal(LIVE_PACKET.LIVE_BATCH, 'live_batch');
  assert.ok(manifest.capabilities.includes('browser-control-plane'));
  assert.ok(manifest.capabilities.includes('action-batching'));
});
