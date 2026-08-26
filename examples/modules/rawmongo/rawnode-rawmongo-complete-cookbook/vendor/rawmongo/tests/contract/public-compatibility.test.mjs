'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { captureRawMongoSurface, compareRawMongoSurface } from '../../compat/manifest.js';

const currentRoot = path.resolve(new URL('../..', import.meta.url).pathname);
const baselineRoot = path.resolve(process.env.RAWMONGO_BASELINE_ROOT || '/nonexistent/rawmongo-baseline');

test('current root module imports through the RawNode alias contract', async () => {
  const current = await import(`${pathToFileURL(path.join(currentRoot, 'index.js')).href}?contract=current`);
  for (const name of [
    'MongoClient', 'Collection', 'Model', 'QueryBuilder', 'Schema', 'Migrator',
    'OperationExecutionRecord', 'RawMongoManager', 'SchemaManifest', 'FieldProtector',
    'RawMongoTracer', 'RawMongoFlightRecorder',
  ]) assert.ok(name in current, `root export missing: ${name}`);
  assert.equal(current.default, current.MongoClient);
});

test('enterprise upgrade is additive against the uploaded known-good public surface', async (context) => {
  try {
    const baseline = await import(`${pathToFileURL(path.join(baselineRoot, 'index.js')).href}?contract=baseline`);
    const current = await import(`${pathToFileURL(path.join(currentRoot, 'index.js')).href}?contract=upgrade`);
    const result = compareRawMongoSurface(captureRawMongoSurface(baseline), captureRawMongoSurface(current));
    assert.equal(result.ok, true, JSON.stringify(result, null, 2));
    assert.equal(result.missing.length, 0);
    assert.equal(result.changed.length, 0);
    assert.ok(result.added.length >= 20, 'enterprise surface should be additive');
  } catch (error) {
    if (error?.code === 'ERR_MODULE_NOT_FOUND' && !process.env.RAWMONGO_BASELINE_ROOT) {
      context.skip('Set RAWMONGO_BASELINE_ROOT to run the baseline compatibility comparison.');
      return;
    }
    throw error;
  }
});
