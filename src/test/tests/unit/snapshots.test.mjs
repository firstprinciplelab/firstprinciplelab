'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { SnapshotClient, SnapshotManager, serializeSnapshot } from 'rawnode-test';
import { ConfigLoader } from 'rawnode-test/config';

test('snapshot serializer is stable for cycles, Maps, Sets, errors, buffers, and sparse arrays', () => {
  const value = { map: new Map([['b', 2], ['a', 1]]), set: new Set([3, 1, 2]), error: new Error('boom'), bytes: Buffer.from('hi'), sparse: [] };
  value.sparse.length = 2;
  value.self = value;
  const one = serializeSnapshot(value);
  const two = serializeSnapshot(value);
  assert.equal(one, two);
  assert.match(one, /"\$ref"/);
  assert.match(one, /"\$type": "Map"/);
  assert.match(one, /"\$type": "Buffer"/);
  assert.match(one, /"\$type": "Empty"/);
});

test('snapshot client rolls back failed retry mutations', () => {
  const client = new SnapshotClient({ update: true, records: {} });
  const checkpoint = client.checkpoint();
  client.createScope(['suite', 'case']).match({ value: 1 });
  assert.equal(client.stats.added, 1);
  client.rollback(checkpoint);
  assert.equal(client.stats.added, 0);
  assert.deepEqual(client.records, {});
});

test('snapshot manager writes atomically and prunes stale records', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rnt-snapshot-'));
  const testFile = path.join(root, 'case.test.mjs');
  await writeFile(testFile, '', 'utf8');
  const config = await new ConfigLoader({ cwd: root }).load({ config: { snapshots: { update: true, prune: true } } });
  const manager = new SnapshotManager(config);
  const prepared = await manager.prepare(testFile);
  const client = new SnapshotClient(prepared);
  client.createScope(['suite', 'case']).match({ value: 1 }, 'kept');
  await manager.commit(client.transaction());
  const document = JSON.parse(await readFile(manager.pathFor(testFile), 'utf8'));
  assert.deepEqual(Object.keys(document.snapshots), ['suite > case :: kept']);
  const leftovers = (await import('node:fs/promises')).readdir(path.dirname(manager.pathFor(testFile)));
  assert.equal((await leftovers).some((name) => name.endsWith('.tmp')), false);
  await rm(root, { recursive: true, force: true });
});

test('snapshot serializer preserves symbol-keyed properties without string-key collisions', () => {
  const local = Symbol('secret');
  const global = Symbol.for('shared');
  const value = {
    'Symbol(secret)': 'string-key',
    [local]: 'local-symbol',
    [global]: 'global-symbol',
  };
  const normalized = JSON.parse(serializeSnapshot(value));
  assert.equal(normalized.properties['Symbol(secret)'], 'string-key');
  assert.deepEqual(Object.fromEntries(normalized.symbols.map((entry) => [entry.key, entry.value])), {
    'Symbol(secret)': 'local-symbol',
    'Symbol.for(shared)': 'global-symbol',
  });
});
