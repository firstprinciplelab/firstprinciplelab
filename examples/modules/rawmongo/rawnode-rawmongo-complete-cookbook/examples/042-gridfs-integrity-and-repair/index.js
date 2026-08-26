'use strict';

import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { GridFSBucket } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const bucket = new GridFSBucket(db, { bucketName: 'cookbook_files' });
await bucket.ensureIndexes();
const inspection = await bucket.inspect();
const orphans = await bucket.findOrphanedChunks({ limit: 100 });
const verification = await bucket.verify({ limit: 100 });
assert.equal(typeof inspection, 'object');
print('gridfs-integrity-and-repair', { inspection, orphanCount: orphans.length ?? orphans.count ?? 0, verification });
  }, { label: "gridfs-integrity-and-repair", topology: "standalone-or-better" });
}

if (isMain(import.meta.url)) await main();
