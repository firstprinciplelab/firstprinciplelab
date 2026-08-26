'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const surfaces = Object.freeze({
  'rawnode-editor-enterprise-v2': [
    'EditorEngine', 'EditorServiceProvider', 'EditorSchema', 'EditorUnitOfWork',
    'RawMongoEditorRepository', 'MemoryEditorRepository', 'EditorDoctorCommand',
  ],
  'rawnode-editor-enterprise-v2/client': [
    'RawEditor', 'RawEditorState', 'EditorRealtimeClient', 'OfflineOperationQueue',
    'EditorCodePreview', 'ClientSchema',
  ],
  'rawnode-editor-enterprise-v2/testing': [
    'createEditorTestHarness', 'EditorAssertions', 'FakeEditorTransport',
  ],
  'rawnode-editor-enterprise-v2/config': ['default'],
});

test('every documented package surface resolves without eagerly requiring RawMongo or browser globals', async () => {
  for (const [specifier, expected] of Object.entries(surfaces)) {
    const module = await import(specifier);
    for (const name of expected) assert.ok(name in module, `${specifier} should export ${name}`);
  }
});

test('package remains zero-dependency and publishes every declaration referenced by exports', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  assert.deepEqual(pkg.dependencies || {}, {});
  assert.deepEqual(pkg.optionalDependencies || {}, {});
  assert.deepEqual(pkg.peerDependencies || {}, {});

  for (const [subpath, entry] of Object.entries(pkg.exports || {})) {
    if (!entry || typeof entry !== 'object' || !entry.types) continue;
    const declaration = path.join(root, entry.types.replace(/^\.\//, ''));
    assert.equal((await stat(declaration)).isFile(), true, `${subpath} is missing ${entry.types}`);
  }
});
