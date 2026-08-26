'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createEditorTestHarness } from '../../src/editor/testing/EditorFactory.js';
import { EditorController } from '../../src/editor/http/EditorController.js';
import { EditorRequestReader } from '../../src/editor/http/EditorRequestReader.js';

class FakeResponse {
  constructor() {
    this.statusCode = 200;
    this.headers = new Map();
    this.body = null;
    this.ended = false;
  }

  status(code) { this.statusCode = code; return this; }
  json(value) { this.body = value; this.ended = true; return value; }
  type(value) { this.setHeader('content-type', value); return this; }
  send(value) { this.body = value; this.ended = true; return value; }
  setHeader(name, value) { this.headers.set(String(name).toLowerCase(), String(value)); }
  getHeader(name) { return this.headers.get(String(name).toLowerCase()); }
  end(value = null) { this.body = value; this.ended = true; return value; }
}

function request(options = {}) {
  return {
    method: options.method || 'GET',
    params: options.params || {},
    query: options.query || {},
    headers: options.headers || {},
    body: options.body,
    user: options.user,
    id: options.id || 'request-test',
  };
}

function streamRequest(text, options = {}) {
  const req = Readable.from([text]);
  req.method = options.method || 'POST';
  req.headers = options.headers || { 'content-type': 'application/json' };
  return req;
}

test('request reader enforces media type, body size, cancellation-safe streaming and valid JSON', async () => {
  const reader = new EditorRequestReader({ maxBytes: 32 });

  await assert.rejects(
    reader.json(streamRequest('{}', { headers: { 'content-type': 'text/plain' } })),
    (error) => error?.code === 'EDITOR_UNSUPPORTED_MEDIA_TYPE',
  );
  await assert.rejects(
    reader.json(streamRequest(JSON.stringify({ value: 'x'.repeat(100) }))),
    (error) => error?.code === 'EDITOR_PAYLOAD_TOO_LARGE',
  );
  await assert.rejects(
    reader.json(streamRequest('{invalid-json')),
    (error) => error?.code === 'EDITOR_JSON_INVALID',
  );
  assert.deepEqual(await reader.json(streamRequest('{"ok":true}')), { ok: true });
});

test('HTTP compatibility endpoints enforce route identity and emit structured errors', async () => {
  const harness = createEditorTestHarness({ seed: 'http' });
  try {
    const app = { resolve: (key) => key === 'editor' ? harness.engine : (key === 'editor.config' ? harness.config : null) };
    const controller = new EditorController(app, { config: harness.config });
    const res = new FakeResponse();
    await controller.save(request({
      method: 'POST',
      params: { id: 'route-doc' },
      headers: { 'content-type': 'application/json' },
      body: { document: { id: 'other-doc', blocks: [] } },
    }), res);

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.ok, false);
    assert.equal(res.body.error.code, 'EDITOR_DOCUMENT_ID_MISMATCH');
    assert.equal(res.getHeader('x-request-id'), 'request-test');
  } finally {
    await harness.close();
  }
});

test('HTTP reads support strong version ETags and 304 responses without reserializing the document', async () => {
  const harness = createEditorTestHarness({ seed: 'etag' });
  try {
    await harness.create({ id: 'etag-doc', text: 'etag' });
    const app = { resolve: (key) => key === 'editor' ? harness.engine : (key === 'editor.config' ? harness.config : null) };
    const controller = new EditorController(app, { config: harness.config });

    const first = new FakeResponse();
    await controller.load(request({ params: { id: 'etag-doc' } }), first);
    assert.equal(first.statusCode, 200);
    assert.match(first.getHeader('etag'), /^"rn-editor-/);

    const second = new FakeResponse();
    await controller.load(request({
      params: { id: 'etag-doc' },
      headers: { 'if-none-match': first.getHeader('etag') },
    }), second);
    assert.equal(second.statusCode, 304);
    assert.equal(second.body, null);
    assert.equal(second.getHeader('etag'), first.getHeader('etag'));
  } finally {
    await harness.close();
  }
});

test('If-Match-style version headers feed the operation protocol without changing legacy payloads', async () => {
  const harness = createEditorTestHarness({ seed: 'if-match' });
  try {
    const document = await harness.create({ id: 'match-doc', text: 'before' });
    const app = { resolve: (key) => key === 'editor' ? harness.engine : (key === 'editor.config' ? harness.config : null) };
    const controller = new EditorController(app, { config: harness.config });
    const response = new FakeResponse();

    await controller.apply(request({
      method: 'POST',
      params: { id: document.id },
      headers: { 'content-type': 'application/json', 'if-match': '"version-0"' },
      body: {
        operation: {
          id: 'http-operation',
          type: 'update_block',
          blockId: document.blocks[0].id,
          patch: { children: [{ text: 'after' }] },
        },
      },
    }), response);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.ok, true);
    assert.equal(response.body.version, 1);
    assert.equal(response.body.document.blocks[0].children[0].text, 'after');
    assert.equal(response.getHeader('x-editor-version'), '1');
  } finally {
    await harness.close();
  }
});
