'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs/promises');
const { MemorySuppressionStore, FSSuppressionStore, DeliverabilityManager } = require('../../src/submodules/enterprise');

test('memory suppression blocks suppressed recipients', async () => {
  const suppression = new MemorySuppressionStore();
  await suppression.add('User@Example.com', 'complained');
  const check = await suppression.check(['user@example.com', 'ok@example.com']);
  assert.equal(check.ok, false);
  assert.equal(check.suppressed[0].reason, 'complained');
  assert.deepEqual(check.allowed, ['ok@example.com']);
});

test('fs suppression persists asynchronously', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rnmail-supp-'));
  const one = new FSSuppressionStore({ dir });
  await one.init();
  await one.add('persist@example.com', 'bounced');
  await one.close();

  const two = new FSSuppressionStore({ dir });
  await two.init();
  assert.equal(await two.has('persist@example.com'), true);
  await two.close();
});

test('deliverability adds one-click unsubscribe headers for marketing mail', async () => {
  const manager = new DeliverabilityManager({
    unsubscribe: { baseUrl: 'https://example.com/unsubscribe', secret: 'test-secret', oneClick: true },
  });
  const message = { to: ['a@example.com'], subject: 'Hi', category: 'marketing', headers: {} };
  const out = await manager.prepare(message, { tenant: 'acme', listId: 'weekly' });
  assert.equal(out.classification.requiresUnsubscribe, true);
  assert.match(message.headers['List-Unsubscribe'], /https:\/\/example\.com\/unsubscribe/);
  assert.equal(message.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  assert.equal(message.headers['X-RawNode-Tenant'], 'acme');
});
