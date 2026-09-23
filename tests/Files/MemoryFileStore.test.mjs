import test from 'node:test';
import assert from 'node:assert/strict';
import { finished } from 'node:stream/promises';
import MemoryFileStore from '../../app/Files/Storage/MemoryFileStore.js';

test('memory store quarantines, hashes, promotes, and streams bytes', async () => {
  const store = new MemoryFileStore();
  const handle = await store.beginQuarantineWrite('version-1');
  handle.stream.end(Buffer.from('first-principle-lab'));
  await finished(handle.stream);
  const stored = await store.commitQuarantine(handle);
  assert.equal(stored.bytes, 19);
  assert.match(stored.sha256, /^[a-f0-9]{64}$/);
  await store.promote(stored.quarantineKey, 'assets/version-1.blob');
  const chunks = [];
  for await (const chunk of await store.openRead('assets/version-1.blob')) chunks.push(chunk);
  assert.equal(Buffer.concat(chunks).toString(), 'first-principle-lab');
});
