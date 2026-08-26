'use strict';

import { once } from 'node:events';
import { Readable } from 'node:stream';
import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { GridFSBucket } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const bucket = new GridFSBucket(db, { bucketName: 'cookbook_files', chunkSizeBytes: 64 * 1024 });
const upload = bucket.openUploadStream('hello.txt', { metadata: { cookbook: true } });
Readable.from(['RawNode ', 'RawMongo']).pipe(upload);
await once(upload, 'finish');
assert.equal(Boolean(upload.id), true);
print('gridfs-upload', { id: String(upload.id), filename: 'hello.txt' });
  }, { label: "gridfs-upload", topology: "standalone-or-better" });
}

if (isMain(import.meta.url)) await main();
