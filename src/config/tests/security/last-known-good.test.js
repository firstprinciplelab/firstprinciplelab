'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { LastKnownGoodStore } from '../../src/enterprise/persistence/LastKnownGoodStore.js';

test('last-known-good artifacts are atomically persisted, signed, and tamper detected', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-config-lkg-'));
  const file = path.join(root, 'last-known-good.json');
  const store = new LastKnownGoodStore({ path: file, hmacKey: 's'.repeat(64), requireSignature: true });
  await store.save({ app: { name: 'RawNode' } }, { version: 7, environment: 'production' });
  const loaded = await store.load();
  assert.equal(loaded.snapshot.app.name, 'RawNode');
  assert.equal(loaded.metadata.signed, true);

  const artifact = JSON.parse(await readFile(file, 'utf8'));
  artifact.snapshot.app.name = 'tampered';
  await writeFile(file, JSON.stringify(artifact));
  await assert.rejects(() => store.load(), (error) => error.code === 'CONFIG_LKG_HASH_MISMATCH');
});
