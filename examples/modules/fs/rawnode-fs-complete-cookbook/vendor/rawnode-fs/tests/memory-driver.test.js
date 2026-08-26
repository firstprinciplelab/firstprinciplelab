'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRNFS } from '../src/fs/index.js';

async function streamToString(stream) {
  let out = '';
  for await (const chunk of stream) out += chunk.toString();
  return out;
}

test('memory driver supports write/read/list/copy/move/remove', async () => {
  const fs = createRNFS({ mounts: { mem: { driver: 'memory' } }, audit: { enabled: false } });

  const written = await fs.write('memory://mem/docs/a.txt', 'hello memory', { contentType: 'text/plain' });
  assert.equal(written.metadata.size, 'hello memory'.length);

  assert.equal(await streamToString(await fs.read('memory://mem/docs/a.txt')), 'hello memory');
  assert.equal((await fs.stat('memory://mem/docs/a.txt')).type, 'file');

  const list = await fs.list('memory://mem/docs');
  assert.equal(list.items.some((item) => item.name === 'a.txt'), true);

  await fs.copy('memory://mem/docs/a.txt', 'memory://mem/docs/b.txt');
  assert.equal(await fs.exists('memory://mem/docs/b.txt'), true);

  await fs.move('memory://mem/docs/b.txt', 'memory://mem/docs/c.txt');
  assert.equal(await fs.exists('memory://mem/docs/b.txt'), false);
  assert.equal(await fs.exists('memory://mem/docs/c.txt'), true);

  await fs.remove('memory://mem/docs/c.txt');
  assert.equal(await fs.exists('memory://mem/docs/c.txt'), false);
  await fs.close();
});


