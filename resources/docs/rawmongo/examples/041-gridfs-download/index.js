'use strict';

import { once } from 'node:events';
import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { GridFSBucket } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const bucket = new GridFSBucket(db, { bucketName: 'cookbook_files' });
const upload = bucket.openUploadStream('download.txt');
upload.end('download-body');
await once(upload, 'finish');
const download = bucket.openDownloadStream(upload.id);
const chunks = [];
for await (const chunk of download) chunks.push(chunk);
const body = Buffer.concat(chunks).toString('utf8');
assert.equal(body, 'download-body');
print('gridfs-download', { id: String(upload.id), body });
  }, { label: "gridfs-download", topology: "standalone-or-better" });
}

if (isMain(import.meta.url)) await main();
