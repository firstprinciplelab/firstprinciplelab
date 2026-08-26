'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MongoClient } from '#rawmongo';

const uri = process.env.RAWMONGO_TLS_URI || process.env.RAWMONGO_AUTH_URI;

test('TLS/authenticated deployment connects with explicitly supplied trust material', { skip: !uri }, async () => {
  const tlsCAFile = process.env.RAWMONGO_TLS_CA_FILE;
  const options = { profile: 'production' };
  if (tlsCAFile) options.tlsCA = await readFile(tlsCAFile);
  const client = new MongoClient(uri, options);
  await client.connect();
  try {
    const result = await client.db('admin').command({ ping: 1 });
    assert.equal(result.ok, 1);
  } finally { await client.close({ force: true }); }
});
