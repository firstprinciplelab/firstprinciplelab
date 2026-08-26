'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  AuditLogger,
  MemoryMetadata,
  Metrics,
  createRNFS,
} from '../src/fs/index.js';

test('metadata records are bounded, cursor-paged, projected, and revision protected', async () => {
  const metadata = new MemoryMetadata({ maxSearchLimit: 2, maxRecordBytes: 4096, maxTags: 4 });
  for (const name of ['a', 'b', 'c']) {
    await metadata.upsert({
      uri: `memory://memory/${name}`,
      scheme: 'memory',
      mount: 'memory',
      path: `/${name}`,
      tenantId: 't1',
      tags: ['one'],
      customMeta: { safe: name },
    });
  }
  const first = await metadata.searchPage({ tenantId: 't1' }, { limit: 2, projection: ['uri', 'metadataRevision'] });
  assert.equal(first.items.length, 2);
  assert.equal(first.truncated, true);
  assert.ok(first.nextCursor);
  assert.deepEqual(Object.keys(first.items[0]).sort(), ['metadataRevision', 'uri']);
  const second = await metadata.searchPage({ tenantId: 't1' }, { limit: 2, cursor: first.nextCursor });
  assert.deepEqual(second.items.map((entry) => entry.uri), ['memory://memory/c']);

  const current = await metadata.getByURI('memory://memory/a');
  await assert.rejects(
    metadata.upsert({ ...current, customMeta: { safe: 'changed' } }, { expectedRevision: current.metadataRevision + 1 }),
    (error) => error.code === 'RNFS_METADATA_REVISION_CONFLICT',
  );
  const updated = await metadata.upsert({ ...current, customMeta: { safe: 'changed' } }, { expectedRevision: current.metadataRevision });
  assert.equal(updated.metadataRevision, current.metadataRevision + 1);

  const polluted = JSON.parse('{"uri":"memory://memory/x","scheme":"memory","mount":"memory","path":"/x","customMeta":{"__proto__":{"polluted":true}}}');
  await assert.rejects(metadata.upsert(polluted), /blocked|prototype|metadata/i);
  assert.equal({}.polluted, undefined);
  await metadata.close();
});

test('metrics drop excessive cardinality and ignore unsafe labels', () => {
  const metrics = new Metrics({ maxSeries: 16, allowedLabels: ['op'] });
  for (let index = 0; index < 40; index++) {
    metrics.inc('operations_total', 1, { op: `op-${index}`, uri: `secret://${index}` });
  }
  const snapshot = metrics.snapshot();
  assert.equal(snapshot.series, 16);
  assert.equal(snapshot.droppedSeries, 24);
  assert.doesNotMatch(metrics.prometheus(), /secret:\/\//);
});

test('audit logger redacts secrets, preserves a verifiable hash chain, and enforces event size', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rnfs-audit-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const audit = new AuditLogger({ dir, maxEventBytes: 512, maxQueueItems: 2, maxQueueBytes: 2048 });
  await audit.append({
    type: 'write',
    uri: 'https://example.test/object?signature=top-secret',
    authorization: 'Bearer secret',
    nested: { privateKey: 'secret-key', safe: 'visible' },
  });
  await assert.rejects(audit.append({ type: 'oversize', value: 'x'.repeat(2000) }), /size limit|too large|exceed/i);
  await audit.close();
  const log = await readFile(path.join(dir, 'audit.log'), 'utf8');
  assert.doesNotMatch(log, /top-secret|Bearer secret|secret-key/);
  assert.match(log, /\?\[redacted\]/);
  assert.equal((await audit.verify()).ok, true);
});

test('post-object metadata failure becomes a partial commit with a reconciliation record', async () => {
  const failingMetadata = {
    async ensureIndexes() {},
    async getByURI() { return null; },
    async upsert() { throw Object.assign(new Error('metadata unavailable'), { code: 'MONGO_DOWN' }); },
    async removeByURI() { return false; },
    async search() { return []; },
    async health() { return { ok: false }; },
    async close() {},
  };
  const fs = createRNFS({
    audit: { enabled: false },
    metadata: failingMetadata,
    mounts: { memory: { driver: 'memory' } },
  });
  await assert.rejects(
    fs.write('memory://memory/partial.txt', 'committed'),
    (error) => error.code === 'RNFS_PARTIAL_COMMIT' && error.committed === true,
  );
  assert.equal((await fs.reconciliationStatus({ state: 'pending' })).length, 1);
  assert.equal(await fs.mounts.get('memory').driver.exists({ key: 'partial.txt' }), true);
  await fs.close();
});
