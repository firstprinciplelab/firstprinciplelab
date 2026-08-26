'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ConfigKernel } from '../../index.js';

test('last-known-good artifact is atomic, signed, and recoverable', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'rawnode-config-lkg-'));
  const file = path.join(directory, 'config.lkg.json');
  const key = 'last-known-good-test-key-at-least-thirty-two-bytes';
  const first = new ConfigKernel({ profile: 'strict', lastKnownGood: { path: file, hmacKey: key, requireSignature: true, fsync: false } });
  try {
    await first.commit({ app: { name: 'recoverable' } }, { writeLastKnownGood: true });
  } finally { await first.close(); }
  const second = new ConfigKernel({ profile: 'strict', lastKnownGood: { path: file, hmacKey: key, requireSignature: true, fsync: false } });
  try {
    const result = await second.recover();
    assert.equal(result.snapshot.value.app.name, 'recoverable');
    assert.equal(second.get('app.name'), 'recoverable');
  } finally { await second.close(); await rm(directory, { recursive: true, force: true }); }
});
