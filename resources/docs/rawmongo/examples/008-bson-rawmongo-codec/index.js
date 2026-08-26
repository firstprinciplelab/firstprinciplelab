'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { createBSON } from '#bson';
import { RawMongoBsonCodec } from '#bson/rawmongo';

export async function main() {
    const runtime = createBSON({ profile: 'production', toBSONAllowlist: [] });
const codec = new RawMongoBsonCodec(runtime, { maxMessageSizeBytes: 1024 * 1024 });
const message = codec.encodeOpMsg({ ping: 1, $db: 'admin' }, { checksumPresent: true });
const contiguous = message.toBuffer();
assert.equal(contiguous.readInt32LE(12), 2013);
assert.equal(message.byteLength > 21, true);
const segments = message.segments.length;
message.release();
await codec.close();
await runtime.close();
print('bson-rawmongo-codec', { segments, released: true });
  }

  if (isMain(import.meta.url)) await main();
