'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Readable } from 'node:stream';
import { createRNFS } from '../src/fs/index.js';

async function tmpdir() {
  return fsp.mkdtemp(path.join(os.tmpdir(), 'rnfs-'));
}

test('local write/read/stat/list/copy/move/remove with streaming hash', async () => {
  const root = await tmpdir();
  const fs = createRNFS({ mounts: { local: { driver: 'local', root } }, audit: { enabled: false } });

  const payload = Buffer.from('hello enterprise rawnode');
  const res = await fs.write('local://local/docs/a.txt', Readable.from([payload]), { contentType: 'text/plain', metadata: { tags: ['docs'] } });
  assert.equal(res.hashes.sha256.length, 64);
  assert.equal(res.metadata.size, payload.length);

  const stream = await fs.read('local://local/docs/a.txt');
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  assert.equal(Buffer.concat(chunks).toString(), payload.toString());

  const stat = await fs.stat('local://local/docs/a.txt');
  assert.equal(stat.type, 'file');
  assert.equal(stat.size, payload.length);

  const list = await fs.list('local://local/docs');
  assert.equal(list.items[0].name, 'a.txt');

  await fs.copy('local://local/docs/a.txt', 'local://local/docs/b.txt');
  assert.equal(await fs.exists('local://local/docs/b.txt'), true);

  await fs.move('local://local/docs/b.txt', 'local://local/docs/c.txt');
  assert.equal(await fs.exists('local://local/docs/b.txt'), false);
  assert.equal(await fs.exists('local://local/docs/c.txt'), true);

  await fs.remove('local://local/docs/c.txt');
  assert.equal(await fs.exists('local://local/docs/c.txt'), false);
  await fs.close();
});

test('safe path rejects traversal and null byte', async () => {
  const root = await tmpdir();
  const fs = createRNFS({ mounts: { local: { driver: 'local', root } }, audit: { enabled: false } });
  await assert.rejects(() => fs.write('local://local/../escape.txt', 'x'), /Invalid filesystem URI|traversal|outside|Invalid path/i);
  await assert.rejects(() => fs.write('local://local/%00bad.txt', 'x'), /null bytes/i);
  await fs.close();
});


