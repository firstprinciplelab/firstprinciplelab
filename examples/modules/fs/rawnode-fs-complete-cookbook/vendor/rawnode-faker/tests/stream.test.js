'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createFaker } from '../src/index.js';

test('generation stream is lazy, budgeted, and emits exact count', async () => {
  const faker = createFaker({ seed: 'stream', stream: { highWaterMark: 2, budgetMs: 1, maxPerSlice: 3 } });
  try {
    const stream = faker.stream('profile.user', { count: 50, highWaterMark: 2, budgetMs: 1, maxPerSlice: 3 });
    const records = [];
    for await (const record of stream) records.push(record);
    assert.equal(records.length, 50);
    assert.equal(stream.index, 50);
    assert.ok(faker.metrics.snapshot().counters.stream_records_total >= 50);
  } finally { faker.close(); }
});

test('stream exporters write valid JSONL and CSV', async () => {
  const faker = createFaker({ seed: 'export' });
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-faker-'));
  try {
    const jsonlPath = path.join(root, 'users.jsonl');
    await faker.export('profile.user', { count: 10, format: 'jsonl', path: jsonlPath });
    const lines = (await readFile(jsonlPath, 'utf8')).trim().split('\n');
    assert.equal(lines.length, 10);
    assert.equal(JSON.parse(lines[0]).synthetic, true);

    const csvPath = path.join(root, 'products.csv');
    await faker.export('commerce.product', { count: 5, format: 'csv', path: csvPath, headers: ['id', 'sku', 'name', 'price'] });
    const csv = await readFile(csvPath, 'utf8');
    assert.equal(csv.trim().split('\n').length, 6);
    assert.match(csv, /^id,sku,name,price/);
  } finally { faker.close(); }
});

test('stream honors AbortSignal', async () => {
  const faker = createFaker({ seed: 'abort' });
  const controller = new AbortController();
  try {
    const stream = faker.stream('name.fullName', { count: 10_000, signal: controller.signal, maxPerSlice: 1 });
    let seen = 0;
    await assert.rejects(async () => {
      for await (const _record of stream) {
        seen++;
        if (seen === 4) controller.abort();
      }
    }, /aborted/i);
    assert.ok(seen >= 4);
  } finally { faker.close(); }
});
