'use strict';

import { once } from 'node:events';
import { assert, isMain, print } from '../_shared.mjs';
import { createBSON } from '#bson';
import { BsonEncodeStream, BsonDecodeStream } from '#bson/stream';

export async function main() {
    const runtime = createBSON({ profile: 'production', toBSONAllowlist: [] });
const encoder = new BsonEncodeStream(runtime);
const decoder = new BsonDecodeStream(runtime);
encoder.pipe(decoder);
const received = [];
decoder.on('data', (document) => received.push(document));
encoder.write({ id: 1, name: 'one' });
encoder.end({ id: 2, name: 'two' });
await once(decoder, 'end');
assert.deepEqual(received, [{ id: 1, name: 'one' }, { id: 2, name: 'two' }]);
await runtime.close();
print('bson-streaming', { documents: received.length });
  }

  if (isMain(import.meta.url)) await main();
