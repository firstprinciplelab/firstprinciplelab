'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import rawnodeHttp from '../../src/index.js';
import { startApp, withTempDir } from '../helpers/http.js';

function buildMultipart(boundary, parts) {
  const chunks = [];
  for (const part of parts) {
    chunks.push(`--${boundary}\r\n`);
    chunks.push(`Content-Disposition: form-data; name="${part.name}"${part.filename ? `; filename="${part.filename}"` : ''}\r\n`);
    if (part.type) chunks.push(`Content-Type: ${part.type}\r\n`);
    chunks.push('\r\n');
    chunks.push(part.value);
    chunks.push('\r\n');
  }
  chunks.push(`--${boundary}--\r\n`);
  return Buffer.concat(chunks.map((value) => Buffer.isBuffer(value) ? value : Buffer.from(value)));
}

test('multipart parser streams files to disk, accumulates fields and sanitizes filenames', async () => {
  await withTempDir(async (uploadDir) => {
    const app = rawnodeHttp();
    app.post('/upload', rawnodeHttp.multipart({ uploadDir, maxFileBytes: '1kb' }), (req, res) => {
      res.json({ fields: req.body, files: req.files.map(({ fieldName, originalName, filename, size, mimeType, path }) => ({ fieldName, originalName, filename, size, mimeType, path })) });
    });
    const runtime = await startApp(app);
    try {
      const boundary = 'rawnode-boundary-123';
      const body = buildMultipart(boundary, [
        { name: 'title', value: 'Quarterly report' },
        { name: 'tag', value: 'one' },
        { name: 'tag', value: 'two' },
        { name: 'document', filename: '../unsafe.txt', type: 'text/plain', value: Buffer.from('file-data') },
      ]);
      const response = await runtime.request({ method: 'POST', path: '/upload', headers: { 'content-type': `multipart/form-data; boundary=${boundary}` }, body });
      assert.equal(response.status, 200);
      const parsed = response.json();
      assert.deepEqual(parsed.fields, { title: 'Quarterly report', tag: ['one', 'two'] });
      assert.equal(parsed.files.length, 1);
      assert.equal(parsed.files[0].originalName, '../unsafe.txt');
      assert.equal(parsed.files[0].filename, 'unsafe.txt');
      assert.equal(parsed.files[0].size, 9);
      assert.equal(await readFile(parsed.files[0].path, 'utf8'), 'file-data');
    } finally { await runtime.close(); }
  });
});

test('multipart limits reject oversized files and remove partial artifacts', async () => {
  await withTempDir(async (uploadDir) => {
    const app = rawnodeHttp({ profile: 'safe', env: 'production' });
    app.post('/upload', rawnodeHttp.multipart({ uploadDir, maxFileBytes: 4 }), (_req, res) => res.send('never'));
    const runtime = await startApp(app);
    try {
      const boundary = 'rawnode-limit';
      const body = buildMultipart(boundary, [{ name: 'document', filename: 'large.txt', type: 'text/plain', value: 'too-large' }]);
      const response = await runtime.request({ method: 'POST', path: '/upload', headers: { 'content-type': `multipart/form-data; boundary=${boundary}`, accept: 'application/json' }, body });
      assert.equal(response.status, 413);
      assert.equal(response.json().code, 'HTTP_MULTIPART_FILE_LIMIT');
      assert.deepEqual(await readdir(uploadDir), []);
    } finally { await runtime.close(); }
  });
});

test('multipart parser rejects missing and malformed boundaries', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production' });
  app.post('/upload', rawnodeHttp.multipart(), (_req, res) => res.send('never'));
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ method: 'POST', path: '/upload', headers: { 'content-type': 'multipart/form-data', accept: 'application/json' }, body: 'invalid' });
    assert.equal(response.status, 400);
    assert.equal(response.json().code, 'HTTP_MULTIPART_BOUNDARY');
  } finally { await runtime.close(); }
});
