'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  NetworkPolicy,
  createRNFS,
  parseURI,
} from '../src/fs/index.js';
import { assertSafeXml, parseObjectListXml } from '../src/fs/utils/xml.js';

test('URI parser rejects malformed, encoded, and double-encoded traversal', () => {
  for (const uri of [
    'local://local/../escape',
    'local://local/%2e%2e/escape',
    'local://local/%252e%252e/escape',
    'local://local/%00bad',
    'local://local/%E0%A4%A',
  ]) assert.throws(() => parseURI(uri), /RNFS|URI|path|traversal|null|percent|decode/i);
  assert.equal(parseURI('local://local/docs/a.txt').path, '/docs/a.txt');
});

test('XML parser rejects entity declarations, depth bombs, oversized lists, and decodes safe object listings', () => {
  assert.throws(() => assertSafeXml('<!DOCTYPE x [<!ENTITY y "z">]><x>&y;</x>'), /Unsafe XML/i);
  assert.throws(() => assertSafeXml('<a><b><c>x</c></b></a>', { maxDepth: 2 }), /depth/i);
  assert.throws(() => parseObjectListXml('<List><Contents><Key>a</Key></Contents><Contents><Key>b</Key></Contents></List>', { maxItems: 1 }), /maxItems|exceeded/i);
  const parsed = parseObjectListXml('<List><Contents><Key>a&amp;b.txt</Key><Size>3</Size><ETag>"abc"</ETag></Contents></List>');
  assert.deepEqual(parsed.items[0], {
    key: 'a&b.txt', name: 'a&b.txt', type: 'file', size: 3, etag: 'abc', lastModified: null, storageClass: null,
  });
});

test('strict network policy rejects private resolution and pins an approved public address', async () => {
  const privatePolicy = new NetworkPolicy({
    mode: 'strict',
    lookup: async () => [{ address: '127.0.0.1', family: 4 }],
  });
  await assert.rejects(privatePolicy.authorize('https://objects.example.test/file'), (error) => error.code === 'RNFS_NETWORK_PRIVATE_ADDRESS_DENIED');
  await assert.rejects(privatePolicy.authorize('http://objects.example.test/file'), (error) => error.code === 'RNFS_NETWORK_PROTOCOL_DENIED');

  const publicPolicy = new NetworkPolicy({
    mode: 'strict',
    allowedHosts: ['*.example.test'],
    lookup: async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '93.184.216.35', family: 4 },
    ],
  });
  const authorization = await publicPolicy.authorize('https://cdn.example.test/object');
  assert.equal(authorization.address, '93.184.216.34');
  await new Promise((resolve, reject) => authorization.lookup('cdn.example.test', {}, (error, address, family) => {
    if (error) return reject(error);
    assert.equal(address, '93.184.216.34');
    assert.equal(family, 4);
    resolve();
  }));
});

test('local driver rejects symlink mount escape and honors no-overwrite atomically', async (t) => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'rnfs-secure-root-'));
  const outside = await fsp.mkdtemp(path.join(os.tmpdir(), 'rnfs-secure-outside-'));
  t.after(async () => {
    await fsp.rm(root, { recursive: true, force: true });
    await fsp.rm(outside, { recursive: true, force: true });
  });
  await fsp.symlink(outside, path.join(root, 'escape'));
  const fs = createRNFS({ audit: { enabled: false }, mounts: { local: { driver: 'local', root, followSymlinks: false } } });
  await assert.rejects(fs.write('local://local/escape/pwn.txt', 'x'), /symlink|outside|escape|unsafe/i);
  assert.equal(await fsp.stat(path.join(outside)).then(() => true), true);
  await fs.write('local://local/existing.txt', 'one');
  await assert.rejects(fs.write('local://local/existing.txt', 'two', { overwrite: false }), /exist|precondition|conflict/i);
  assert.equal(await fs.getText('local://local/existing.txt', { maxBytes: 32 }), 'one');
  await fs.close();
});
