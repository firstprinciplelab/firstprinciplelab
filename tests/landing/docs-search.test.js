'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import DocsSearchController, {
  buildDocumentationIndex,
  resetDocumentationSearchIndex,
  searchDocumentationIndex,
  searchDocumentationIndexAsync,
} from '../../app/Http/Controllers/Docs/SearchController.js';

function responseRecorder() {
  const record = {
    statusCode: 200,
    headers: new Map(),
    body: null,
  };

  return {
    record,
    status(code) { record.statusCode = code; return this; },
    header(name, value) { record.headers.set(String(name).toLowerCase(), String(value)); return this; },
    cacheControl(value) { return this.header('Cache-Control', value); },
    vary(value) { return this.header('Vary', value); },
    json(value) { record.body = value; return value; },
  };
}

test('documentation index discovers public pages and ignores layout internals', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-docs-search-'));
  try {
    await mkdir(path.join(root, 'networking'), { recursive: true });
    await mkdir(path.join(root, 'layouts'), { recursive: true });

    await writeFile(path.join(root, 'quick-start.md'), `---\ntitle: Quick Start\ndescription: Build the first RawNode endpoint.\n---\n# Quick Start\n\nStart with the Router facade.\n`, 'utf8');
    await writeFile(path.join(root, 'networking', 'unified.rnv'), `@section('title')\nUnified Server\n@endsection\n<h1>Unified Server</h1>\n<h2>One host and one numeric port</h2>\n<p>Run HTTP, WebSocket, TCP, and UDP through one lifecycle.</p>\n`, 'utf8');
    await writeFile(path.join(root, 'layouts', 'internal.rnv'), '<h1>Internal layout</h1>', 'utf8');

    const index = await buildDocumentationIndex({
      root,
      maxDocuments: 100,
      maxFileBytes: 64 * 1024,
      maxIndexBytes: 2 * 1024 * 1024,
      cooperativeBatchSize: 1,
    });

    assert.equal(index.scannedDocuments, 2);
    assert.ok(index.entries.some((entry) => entry.title === 'Quick Start'));
    assert.ok(index.entries.some((entry) => entry.title === 'Unified Server'));
    assert.equal(index.entries.some((entry) => entry.title === 'Internal layout'), false);

    const sync = searchDocumentationIndex(index.entries, 'one numeric port', 5);
    assert.equal(sync[0].title, 'Unified Server');

    const asyncResults = await searchDocumentationIndexAsync(
      index.entries,
      'first endpoint',
      5,
      { batchSize: 1 },
    );
    assert.equal(asyncResults[0].title, 'Quick Start');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('public search endpoint is bounded, cache-aware, and returns stable JSON', async () => {
  resetDocumentationSearchIndex();
  const controller = new DocsSearchController();
  const response = responseRecorder();
  const request = {
    input(name) {
      return { q: 'unified', limit: '4' }[name];
    },
    throwIfAborted() {},
  };

  await controller.search(request, response);

  assert.equal(response.record.statusCode, 200);
  assert.equal(response.record.body.ok, true);
  assert.equal(response.record.body.meta.query, 'unified');
  assert.ok(response.record.body.data.length >= 1);
  assert.equal(response.record.body.data[0].title, 'Unified Server');
  assert.equal(response.record.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.record.headers.get('vary'), 'Accept');
});

test('public search rejects oversized queries before indexing', async () => {
  const controller = new DocsSearchController();
  const response = responseRecorder();
  const request = {
    input(name) { return name === 'q' ? 'x'.repeat(513) : undefined; },
  };

  await controller.search(request, response);
  assert.equal(response.record.statusCode, 400);
  assert.equal(response.record.body.ok, false);
  assert.deepEqual(response.record.body.data, []);
});
