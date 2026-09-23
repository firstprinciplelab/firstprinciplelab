import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createRevocationAwareStream } from '../../app/Files/Services/FileDownloadService.js';

test('long downloads recheck live authorization and stop after revocation', async () => {
  let checks = 0;
  const source = Readable.from([Buffer.from('a'), Buffer.from('b'), Buffer.from('c')]);
  const guarded = createRevocationAwareStream(source, {
    recheckBytes: 1,
    recheckMs: 1000,
    assertAccess: async () => {
      checks += 1;
      if (checks >= 3) throw new Error('grant revoked');
    },
  });
  let received = '';
  await assert.rejects(async () => {
    for await (const chunk of guarded) received += chunk.toString('utf8');
  }, /grant revoked/);
  assert.equal(received, 'a');
});
