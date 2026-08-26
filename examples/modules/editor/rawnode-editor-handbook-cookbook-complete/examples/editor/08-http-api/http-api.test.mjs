'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { EditorController } from 'rawnode/editor';
import { createEditorTestHarness } from 'rawnode/editor/testing';

class Response {
  constructor() { this.statusCode = 200; this.headers = new Map(); this.body = null; }
  status(code) { this.statusCode = code; return this; }
  json(value) { this.body = value; return value; }
  type(value) { this.setHeader('content-type', value); return this; }
  send(value) { this.body = value; return value; }
  setHeader(name, value) { this.headers.set(String(name).toLowerCase(), String(value)); }
  getHeader(name) { return this.headers.get(String(name).toLowerCase()); }
  end(value = null) { this.body = value; return value; }
}
function request({ method = 'GET', params = {}, query = {}, headers = {}, body, id = 'http-example' } = {}) {
  const req = body === undefined ? {} : Readable.from([JSON.stringify(body)]);
  Object.assign(req, { method, params, query, headers, body, id });
  return req;
}

test('HTTP controller returns ETags, 304, and structured stale-version errors', async () => {
  const harness = createEditorTestHarness({ seed: 'http-example' });
  try {
    const document = await harness.create({ id: 'http-doc', text: 'HTTP' });
    const app = { resolve: (key) => key === 'editor' ? harness.engine : key === 'editor.config' ? harness.config : null };
    const controller = new EditorController(app, { config: harness.config });
    const first = new Response();
    await controller.load(request({ params: { id: document.id } }), first);
    assert.equal(first.statusCode, 200);
    assert.match(first.getHeader('etag'), /^"rn-editor-/);

    const notModified = new Response();
    await controller.load(request({ params: { id: document.id }, headers: { 'if-none-match': first.getHeader('etag') } }), notModified);
    assert.equal(notModified.statusCode, 304);

    const mutation = new Response();
    await controller.apply(request({
      method: 'POST',
      params: { id: document.id },
      headers: { 'content-type': 'application/json', 'if-match': '"version-0"' },
      body: { operation: { id: 'http-title', type: 'set_title', title: 'HTTP changed' } },
    }), mutation);
    assert.equal(mutation.body.version, 1);

    const stale = new Response();
    await controller.apply(request({
      method: 'POST',
      params: { id: document.id },
      headers: { 'content-type': 'application/json', 'if-match': '"version-0"' },
      body: { operation: { id: 'http-stale', type: 'set_title', title: 'Stale' } },
    }), stale);
    assert.equal(stale.statusCode, 409);
    assert.equal(stale.body.error.code, 'EDITOR_VERSION_CONFLICT');
  } finally {
    await harness.close();
  }
});
