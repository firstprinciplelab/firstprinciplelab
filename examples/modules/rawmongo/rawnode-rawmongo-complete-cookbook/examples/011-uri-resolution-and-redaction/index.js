'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { resolveMongoUri, redactUri } from '#rawmongo';

export async function main() {
    const resolved = await resolveMongoUri('mongodb://user:secret@127.0.0.1:27017/cookbook?authSource=admin&replicaSet=rs0');
assert.equal(resolved.dbName, 'cookbook');
assert.equal(resolved.options.authSource, 'admin');
assert.equal(resolved.options.replicaSet, 'rs0');
const safe = redactUri('mongodb://user:secret@127.0.0.1:27017/cookbook?authSource=admin');
assert.equal(safe.includes('secret'), false);
print('uri-resolution-and-redaction', { hosts: resolved.hosts, redacted: safe });
  }

  if (isMain(import.meta.url)) await main();
