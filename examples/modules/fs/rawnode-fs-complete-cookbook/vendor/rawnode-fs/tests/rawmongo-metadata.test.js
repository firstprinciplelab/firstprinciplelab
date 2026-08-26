'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { RawMongoMetadata } from '../src/fs/index.js';

class FakeCursor {
  constructor(rows) { this.rows = rows; this.maximum = Infinity; }
  sort() { this.rows.sort((a, b) => a.uri.localeCompare(b.uri)); return this; }
  limit(value) { this.maximum = value; return this; }
  async toArray() { return this.rows.slice(0, this.maximum); }
}

class FakeCollection {
  constructor(rows) { this.rows = rows; this.indexes = []; this.lastFind = null; }
  find(query, options) {
    this.lastFind = { query, options };
    let rows = this.rows.filter((row) => !query.uri?.$gt || row.uri > query.uri.$gt);
    if (options?.projection) {
      const projection = options.projection;
      rows = rows.map((row) => Object.fromEntries(Object.keys(projection).filter((key) => projection[key] && key in row).map((key) => [key, row[key]])));
    }
    return new FakeCursor(rows);
  }
  async createIndex(keys, options) { this.indexes.push({ keys, options }); return options.name; }
  async findOne(query) { return this.rows.find((row) => row.uri === query.uri) || null; }
}

test('RawMongo metadata search is bounded, cursor-based, and projection-safe', async () => {
  const collection = new FakeCollection([
    { uri: 'memory://m/a', tenantId: 't', size: 1 },
    { uri: 'memory://m/b', tenantId: 't', size: 2 },
    { uri: 'memory://m/c', tenantId: 't', size: 3 },
  ]);
  const metadata = new RawMongoMetadata({ client: { collection: () => collection }, maxSearchLimit: 2 });
  const first = await metadata.searchPage({ tenantId: 't' }, { limit: 2, projection: ['size'] });
  assert.deepEqual(first.items, [{ size: 1 }, { size: 2 }]);
  assert.equal(first.nextCursor, 'memory://m/b');
  assert.equal(first.truncated, true);
  assert.equal(collection.lastFind.options.projection.uri, 1, 'uri must be fetched internally for cursor construction');
  const second = await metadata.searchPage({ tenantId: 't' }, { cursor: first.nextCursor, limit: 2 });
  assert.deepEqual(second.items.map((row) => row.uri), ['memory://m/c']);
  assert.equal(second.truncated, false);
});

test('RawMongo metadata installs the required lookup and reconciliation indexes', async () => {
  const collection = new FakeCollection([]);
  const metadata = new RawMongoMetadata({ client: { collection: () => collection } });
  await metadata.ensureIndexes();
  const names = collection.indexes.map((entry) => entry.options.name);
  for (const name of [
    'rnfs_objects_uri',
    'rnfs_objects_inode',
    'rnfs_objects_tenant_mount_path',
    'rnfs_objects_owner_updated',
    'rnfs_objects_tags',
    'rnfs_objects_status_updated',
  ]) assert.ok(names.includes(name), `missing index ${name}`);
});
