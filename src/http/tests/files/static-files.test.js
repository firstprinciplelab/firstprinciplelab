'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { brotliCompress, gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import rawnodeHttp from '../../src/index.js';
import { startApp, withTempDir } from '../helpers/http.js';

const gzipAsync = promisify(gzip);
const brotliAsync = promisify(brotliCompress);

async function createFixture(root) {
  await mkdir(path.join(root, 'docs'), { recursive: true });
  await writeFile(path.join(root, 'hello.txt'), 'hello enterprise rawnode');
  await writeFile(path.join(root, 'docs', 'index.html'), '<h1>docs</h1>');
  await writeFile(path.join(root, 'asset.js'), 'console.log("rawnode")');
  await writeFile(path.join(root, '.secret'), 'hidden');
}

test('static middleware serves GET, HEAD, index files, extension fallbacks and custom headers', async () => {
  await withTempDir(async (root) => {
    await createFixture(root);
    const app = rawnodeHttp();
    app.use(rawnodeHttp.static(root, {
      extensions: ['txt'],
      maxAge: '1h',
      immutable: true,
      setHeaders(res, filePath) {
        res.setHeader('X-Static-File', path.basename(filePath));
      },
    }));
    const runtime = await startApp(app);
    try {
      const get = await runtime.request({ path: '/hello.txt' });
      assert.equal(get.status, 200);
      assert.equal(get.body, 'hello enterprise rawnode');
      assert.match(get.headers['content-type'], /^text\/plain/);
      assert.equal(get.headers['content-length'], String(Buffer.byteLength(get.body)));
      assert.equal(get.headers['x-static-file'], 'hello.txt');
      assert.match(get.headers['cache-control'], /max-age=3600/);
      assert.match(get.headers['cache-control'], /immutable/);

      const head = await runtime.request({ method: 'HEAD', path: '/hello.txt' });
      assert.equal(head.status, 200);
      assert.equal(head.body, '');
      assert.equal(head.headers['content-length'], String(Buffer.byteLength(get.body)));

      const index = await runtime.request({ path: '/docs/' });
      assert.equal(index.status, 200);
      assert.equal(index.body, '<h1>docs</h1>');

      const extension = await runtime.request({ path: '/hello' });
      assert.equal(extension.status, 200);
      assert.equal(extension.body, 'hello enterprise rawnode');
    } finally { await runtime.close(); }
  });
});

test('conditional requests support ETag, Last-Modified and failed preconditions', async () => {
  await withTempDir(async (root) => {
    await createFixture(root);
    const app = rawnodeHttp({ profile: 'safe', env: 'production' });
    app.use(rawnodeHttp.static(root));
    const runtime = await startApp(app);
    try {
      const first = await runtime.request({ path: '/hello.txt' });
      assert.ok(first.headers.etag);
      assert.ok(first.headers['last-modified']);

      const cached = await runtime.request({ path: '/hello.txt', headers: { 'if-none-match': first.headers.etag } });
      assert.equal(cached.status, 304);
      assert.equal(cached.body, '');
      assert.equal(cached.headers.etag, first.headers.etag);

      const dateCached = await runtime.request({ path: '/hello.txt', headers: { 'if-modified-since': first.headers['last-modified'] } });
      assert.equal(dateCached.status, 304);

      const failed = await runtime.request({ path: '/hello.txt', headers: { 'if-match': '"different"' } });
      assert.equal(failed.status, 412);
      assert.equal(failed.body, '');
    } finally { await runtime.close(); }
  });
});

test('single byte ranges, suffix ranges, If-Range and unsatisfiable ranges are correct', async () => {
  await withTempDir(async (root) => {
    await createFixture(root);
    const app = rawnodeHttp();
    app.use(rawnodeHttp.static(root));
    const runtime = await startApp(app);
    try {
      const partial = await runtime.request({ path: '/hello.txt', headers: { range: 'bytes=0-4' } });
      assert.equal(partial.status, 206);
      assert.equal(partial.body, 'hello');
      assert.equal(partial.headers['content-range'], 'bytes 0-4/24');
      assert.equal(partial.headers['content-length'], '5');

      const suffix = await runtime.request({ path: '/hello.txt', headers: { range: 'bytes=-7' } });
      assert.equal(suffix.status, 206);
      assert.equal(suffix.body, 'rawnode');

      const ignored = await runtime.request({ path: '/hello.txt', headers: { range: 'bytes=0-4', 'if-range': '"stale"' } });
      assert.equal(ignored.status, 200);
      assert.equal(ignored.body, 'hello enterprise rawnode');

      const invalid = await runtime.request({ path: '/hello.txt', headers: { range: 'bytes=999-1000' } });
      assert.equal(invalid.status, 416);
      assert.equal(invalid.headers['content-range'], 'bytes */24');

      const multi = await runtime.request({ path: '/hello.txt', headers: { range: 'bytes=0-1,4-5' } });
      assert.equal(multi.status, 416);
    } finally { await runtime.close(); }
  });
});

test('path containment, malformed encodings and dotfile policies reject unsafe access', async () => {
  await withTempDir(async (base) => {
    const root = path.join(base, 'public');
    await mkdir(root, { recursive: true });
    await createFixture(root);
    await writeFile(path.join(base, 'outside.txt'), 'outside');

    const app = rawnodeHttp({ profile: 'safe', env: 'production' });
    app.use(rawnodeHttp.static(root, { fallthrough: false, dotfiles: 'deny' }));
    const runtime = await startApp(app);
    try {
      const dotfile = await runtime.request({ path: '/.secret', headers: { accept: 'application/json' } });
      assert.equal(dotfile.status, 403);
      assert.equal(dotfile.json().code, 'HTTP_DOTFILE_DENIED');

      const encodedTraversal = await runtime.raw(`GET /%2e%2e/outside.txt HTTP/1.1\r\nHost: 127.0.0.1:${runtime.port}\r\nConnection: close\r\nAccept: application/json\r\n\r\n`);
      assert.match(encodedTraversal, /^HTTP\/1\.1 (400|403|404) /);
      assert.doesNotMatch(encodedTraversal, /outside\r?\n?$/);

      const malformed = await runtime.raw(`GET /%zz HTTP/1.1\r\nHost: 127.0.0.1:${runtime.port}\r\nConnection: close\r\nAccept: application/json\r\n\r\n`);
      assert.match(malformed, /^HTTP\/1\.1 400 /);
    } finally { await runtime.close(); }
  });
});

test('symlinks cannot escape the configured static root by default', async (t) => {
  await withTempDir(async (base) => {
    const root = path.join(base, 'public');
    await mkdir(root, { recursive: true });
    await writeFile(path.join(base, 'private.txt'), 'private');
    try {
      await symlink(path.join(base, 'private.txt'), path.join(root, 'escape.txt'));
    } catch (error) {
      if (['EPERM', 'EACCES', 'ENOSYS'].includes(error?.code)) {
        t.skip(`symlinks unavailable: ${error.code}`);
        return;
      }
      throw error;
    }

    const app = rawnodeHttp({ profile: 'safe', env: 'production' });
    app.use(rawnodeHttp.static(root, { fallthrough: false }));
    const runtime = await startApp(app);
    try {
      const response = await runtime.request({ path: '/escape.txt', headers: { accept: 'application/json' } });
      assert.equal(response.status, 403);
      assert.equal(response.json().code, 'HTTP_FILE_SYMLINK_ESCAPE');
    } finally { await runtime.close(); }
  });
});

test('precompressed assets negotiate Brotli and gzip without losing original MIME type', async () => {
  await withTempDir(async (root) => {
    await createFixture(root);
    const original = await readFile(path.join(root, 'asset.js'));
    await writeFile(path.join(root, 'asset.js.br'), await brotliAsync(original));
    await writeFile(path.join(root, 'asset.js.gz'), await gzipAsync(original));

    const app = rawnodeHttp();
    app.use(rawnodeHttp.static(root, { precompressed: true }));
    const runtime = await startApp(app);
    try {
      const br = await runtime.request({ path: '/asset.js', headers: { 'accept-encoding': 'gzip;q=0.5, br;q=1' } });
      assert.equal(br.status, 200);
      assert.equal(br.headers['content-encoding'], 'br');
      assert.match(br.headers.vary, /Accept-Encoding/i);
      assert.match(br.headers['content-type'], /javascript/);
      assert.deepEqual(br.buffer, await readFile(path.join(root, 'asset.js.br')));

      const gzipResponse = await runtime.request({ path: '/asset.js', headers: { 'accept-encoding': 'br;q=0, gzip;q=0.9' } });
      assert.equal(gzipResponse.headers['content-encoding'], 'gzip');
      assert.deepEqual(gzipResponse.buffer, await readFile(path.join(root, 'asset.js.gz')));

      const identity = await runtime.request({ path: '/asset.js', headers: { 'accept-encoding': 'br;q=0, gzip;q=0' } });
      assert.equal(identity.headers['content-encoding'], undefined);
      assert.equal(identity.body, original.toString());
    } finally { await runtime.close(); }
  });
});

test('res.sendFileAsync and download reuse the hardened FileResponder', async () => {
  await withTempDir(async (root) => {
    await createFixture(root);
    const app = rawnodeHttp();
    app.get('/file', async (_req, res) => res.sendFileAsync('hello.txt', { root }));
    app.get('/download', (req, res) => {
      res.download(path.join(root, 'hello.txt'), 'report.txt');
      return res._sendFilePromise;
    });
    const runtime = await startApp(app);
    try {
      const file = await runtime.request({ path: '/file' });
      assert.equal(file.status, 200);
      assert.equal(file.body, 'hello enterprise rawnode');

      const download = await runtime.request({ path: '/download' });
      assert.equal(download.status, 200);
      assert.match(download.headers['content-disposition'], /^attachment;/);
      assert.match(download.headers['content-disposition'], /report\.txt/);
      assert.equal(download.body, 'hello enterprise rawnode');
    } finally { await runtime.close(); }
  });
});
