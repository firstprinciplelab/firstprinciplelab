'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveUploadManager, LIVE_UPLOAD_STATE } from '#rawnode-live/browser';

test('upload manager validates files and keeps bytes on HTTP data plane', async () => {
  const requests = [];
  const originalFetch = globalThis.fetch;
  const originalLocation = globalThis.location;
  globalThis.location = new URL('https://app.example.test/');
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), body: options.body });
    if (String(url).includes('negotiate')) return { ok: true, json: async () => ({ files: [{ url: '/put', method: 'PUT' }], uploadId: 'u' }) };
    if (String(url).includes('finalize')) return { ok: true, json: async () => ({ ok: true }) };
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ ok: true }) };
  };
  try {
    const manager = new LiveUploadManager({ maxFiles: 1, maxFileBytes: 10, allowedTypes: ['text/plain'], allowedExtensions: ['.txt'], negotiateEndpoint: '/negotiate', finalizeEndpoint: '/finalize' });
    const file = new Blob(['abc'], { type: 'text/plain' });
    Object.defineProperty(file, 'name', { value: 'a.txt' });
    const task = manager.create([file]);
    await task.start();
    assert.equal(task.state, LIVE_UPLOAD_STATE.COMPLETE);
    assert.ok(requests.some((request) => request.body instanceof Blob), 'file bytes travel on the upload HTTP request');
    assert.ok(requests.filter((request) => typeof request.body === 'string').every((request) => !request.body.includes('abc')), 'control-plane JSON excludes file bytes');
    const bad = new Blob(['01234567890'], { type: 'text/plain' });
    Object.defineProperty(bad, 'name', { value: 'big.txt' });
    assert.throws(() => manager.create([bad]), /exceeds/i);
    manager.close();
  } finally {
    globalThis.fetch = originalFetch;
    if (originalLocation === undefined) delete globalThis.location; else globalThis.location = originalLocation;
  }
});
