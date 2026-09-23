import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough, Readable } from 'node:stream';
import { gunzipSync } from 'node:zlib';
import TarGzipBuilder from '../../app/Files/Handoff/TarGzipBuilder.js';

test('handoff builder streams a deterministic USTAR archive', async () => {
  const destination = new PassThrough();
  const chunks = [];
  destination.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
  const builder = new TarGzipBuilder();
  await builder.build([{
    name: 'manifest.json', size: 2, openStream: async () => Readable.from(Buffer.from('{}')),
  }], destination);
  const tar = gunzipSync(Buffer.concat(chunks));
  assert.equal(tar.subarray(0, 13).toString().replace(/\0+$/, ''), 'manifest.json');
  assert.equal(tar.subarray(512, 514).toString(), '{}');
  assert.equal(tar.subarray(257, 262).toString(), 'ustar');
});
