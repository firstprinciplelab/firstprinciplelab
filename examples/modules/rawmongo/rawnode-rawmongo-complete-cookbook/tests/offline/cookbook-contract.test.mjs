'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('../..', import.meta.url).pathname);

const requiredSections = [
  'Source Audit and Canonical Runtime Map',
  'Raw BSON, Driver, ORM, Enterprise, Schema, and Studio Boundaries',
  'Verified Public APIs, Imports, Exports, and Bindings',
  'Environment and Dotenv Layering',
  'Compatibility, Production, and Strict Profiles',
  '60-Second RawMongo Quick Start',
  'BSON Types, EJSON, Views, Streaming, and Security',
  'MongoClient, URI, Authentication, TLS, and Pooling',
  'Topology, Read Preference, Concerns, and Server Selection',
  'Operation Context, Deadlines, Cancellation, Delivery, and Retry',
  'Database and Collection CRUD',
  'Cursors, Streaming, Pagination, Aggregation, and Bulk Writes',
  'Indexes, Admin, Search Indexes, and Query Plans',
  'Sessions, Transactions, and Change Streams',
  'GridFS',
  'Models, Attributes, Hooks, Casts, and Serialization',
  'QueryBuilder, Scopes, Macros, and Caching',
  'Relationships, Repositories, and Tenancy',
  'Factories, Faker, and Validator Integration',
  'Unit of Work, Domain Events, Audit, and Outbox',
  'Desired-State Schema and Migration Tooling',
  'Data Studio',
  'RawNode Framework and HTTP Integration',
  'Auth, Access, Session, Live, Editor, and Events Integration',
  'Security and Failure-Injection Examples',
  'Metrics, Health, Diagnostics, and Console Commands',
  'Testing and Topology Validation',
  'Complete Article Platform',
  'Complete Multi-Tenant Commerce Platform',
  'Complete Enterprise Operations Platform',
  'Benchmarks',
  'Production Deployment Guide',
  'API-to-Example Index',
  'Validation Status and External Requirements',
  'Final Usage Checklist',
];

test('cookbook contains exactly 100 numbered examples with complete source and instructions', async () => {
  const entries = (await readdir(path.join(root, 'examples'), { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && /^\d{3}-/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  assert.equal(entries.length, 100);
  assert.deepEqual(entries.map((entry) => Number(entry.slice(0, 3))), Array.from({ length: 100 }, (_, index) => index + 1));
  for (const entry of entries) {
    assert.equal((await stat(path.join(root, 'examples', entry, 'index.js'))).isFile(), true);
    const readme = await readFile(path.join(root, 'examples', entry, 'README.md'), 'utf8');
    for (const heading of ['Purpose', 'Level', 'Layer', 'Topology requirements', 'Complete code', 'Run commands', 'Failure behavior', 'Cleanup', 'Production notes', 'Verification']) {
      assert.match(readme, new RegExp(`### ${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    }
  }
});

test('handbook preserves all 35 required major sections in order', async () => {
  const source = await readFile(path.join(root, 'HANDBOOK.md'), 'utf8');
  let previous = -1;
  for (let index = 0; index < requiredSections.length; index++) {
    const heading = `## ${index + 1}. ${requiredSections[index]}`;
    const position = source.indexOf(heading);
    assert.notEqual(position, -1, `missing ${heading}`);
    assert.ok(position > previous, `${heading} is out of order`);
    previous = position;
  }
});

test('all three reference applications expose complete source roots', async () => {
  for (const name of ['article-platform', 'multi-tenant-commerce', 'enterprise-operations']) {
    const source = path.join(root, 'applications', name, 'src', 'index.js');
    assert.equal((await stat(source)).isFile(), true, `${name} source entrypoint is missing`);
    const readme = await readFile(path.join(root, 'applications', name, 'README.md'), 'utf8');
    assert.match(readme, /Topology requirements/i);
    assert.match(readme, /Run/i);
    assert.match(readme, /Cleanup/i);
  }
});
