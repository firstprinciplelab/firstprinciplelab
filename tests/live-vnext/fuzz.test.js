'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLivePacket } from '../../src/live/src/protocol/LiveProtocol.js';
import { LiveOperationLedger } from '../../src/live/src/vnext/delivery/LiveOperationLedger.js';

function seeded(seed = 0x5eed1234) {
  let state = seed >>> 0;
  return () => {
    state = Math.imul(state ^ (state >>> 15), 1 | state);
    state ^= state + Math.imul(state ^ (state >>> 7), 61 | state);
    return ((state ^ (state >>> 14)) >>> 0) / 0x1_0000_0000;
  };
}

function randomValue(random, depth = 0) {
  const kind = Math.floor(random() * (depth > 3 ? 5 : 9));
  if (kind === 0) return null;
  if (kind === 1) return random() > 0.5;
  if (kind === 2) return Math.floor(random() * 1_000_000);
  if (kind === 3) return `s-${Math.floor(random() * 1_000_000)}`;
  if (kind === 4) return undefined;
  if (kind === 5) return [randomValue(random, depth + 1), randomValue(random, depth + 1)];
  if (kind === 6) return { type: random() > 0.3 ? 'live_action' : '', payload: randomValue(random, depth + 1), v: Math.floor(random() * 7) };
  if (kind === 7) return { event: 'live:hello', data: { supportedVersions: [3, 2, 1] } };
  return JSON.parse('{"type":"live_action","meta":{"__proto__":{"polluted":true}}}');
}

test('seeded malformed protocol corpus always settles and never pollutes prototypes', () => {
  const random = seeded();
  for (let index = 0; index < 2_000; index++) {
    const input = randomValue(random);
    try {
      const packet = normalizeLivePacket(input, { maxBytes: 16 * 1024 });
      assert.equal(typeof packet.type, 'string');
      assert.ok(Object.isFrozen(packet));
    } catch (error) {
      assert.ok(error instanceof Error);
    }
    assert.equal({}.polluted, undefined);
  }
});

test('seeded duplicate deliveries always return one canonical ledger record', () => {
  const random = seeded(0x1d3e007);
  const ledger = new LiveOperationLedger({ maxEntries: 256, ttlMs: 60_000 });
  const expected = new Map();
  for (let index = 0; index < 1_000; index++) {
    const bucket = Math.floor(random() * 128);
    const operationId = `fuzz:${bucket}`;
    const input = { component: 'counter', action: 'increment', params: [bucket] };
    const admission = ledger.admit({ operationId, input, componentName: 'counter', action: 'increment' });
    if (!expected.has(operationId)) {
      expected.set(operationId, input);
      assert.equal(admission.duplicate, false);
      ledger.transition(operationId, 'queued');
      ledger.transition(operationId, 'accepted');
      ledger.commit(operationId, { bucket });
    } else {
      assert.equal(admission.duplicate, true);
      assert.deepEqual(admission.record.result, { bucket });
    }
  }
  assert.equal(ledger.snapshot().entries, expected.size);
});
