'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createConfig } from '../../index.js';
import { DistributedConfigCoordinator } from '../../src/enterprise/control/DistributedConfigCoordinator.js';
import { MemoryRolloutTransport } from '../../src/enterprise/testing/index.js';

test('distributed coordinator validates before commit and converges two nodes', async () => {
  const transport = new MemoryRolloutTransport();
  const options = {
    mutation: { allow: ['features.**'], deny: [] },
    patch: { requireSignature: false, requireBaseHash: false, allowUnsignedLocal: true }
  };
  const one = createConfig({ enterprise: options });
  const two = createConfig({ enterprise: options });
  const c1 = new DistributedConfigCoordinator(one, transport, { nodeId: 'one', policy: 'all', timeoutMs: 2000 });
  const c2 = new DistributedConfigCoordinator(two, transport, { nodeId: 'two', policy: 'all', timeoutMs: 2000 });
  try {
    one.loadSnapshot({ features: { alpha: false } });
    two.loadSnapshot({ features: { alpha: false } });
    await Promise.all([c1.start(), c2.start()]);
    const result = await c1.propose({ nonce: 'distributed-1', operations: [{ op: 'set', path: 'features.alpha', value: true }] }, { nodes: ['two'] });
    assert.equal(result.ok, true);
    await new Promise((resolve) => setTimeout(resolve, 25));
    assert.equal(one.get('features.alpha'), true);
    assert.equal(two.get('features.alpha'), true);
  } finally {
    await Promise.allSettled([c1.close(), c2.close(), one.close(), two.close()]);
  }
});
