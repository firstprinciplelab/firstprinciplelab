---
title: RawMongo GridFS Main Features
description: Complete production reference for RawMongo GridFSBucket, including upload streams, download streams, metadata, revisions, lifecycle management, indexing, error handling, and RawNode integration.
route: /docs/1.x/rawmongo/gridfs/features
---


This page is the production reference for **RawMongo GridFS**, implemented through `GridFSBucket` in `src/rawmongo/gridfs/bucket.js`.

RawMongo GridFS provides a stream-based file storage layer for MongoDB-backed RawNode applications. It stores file metadata in one collection and binary chunks in another collection, while exposing familiar upload, download, query, rename, delete, and drop operations.

```js
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Mongo } from '#rawmongo';

const bucket = Mongo.gridfs({ bucketName: 'uploads' });
const fileId = Mongo.objectId();

await pipeline(
  createReadStream('./invoice.pdf'),
  bucket.openUploadStreamWithId(fileId, 'invoice.pdf', {
    metadata: {
      contentType: 'application/pdf',
      tenant_id: 'tenant_001',
    },
  })
);
```

---

### Feature map

| Feature | API |
|---|---|
| Create a bucket | `new GridFSBucket(db, options)` |
| Facade bucket | `Mongo.gridfs(options)` |
| Upload with generated id | `bucket.openUploadStream(filename, options)` |
| Upload with known id | `bucket.openUploadStreamWithId(id, filename, options)` |
| Download by id | `bucket.openDownloadStream(id)` |
| Download by filename/revision | `bucket.openDownloadStreamByName(filename, options)` |
| Query file metadata | `bucket.find(filter, options)` |
| Rename file | `bucket.rename(id, newName)` |
| Delete file and chunks | `bucket.delete(id)` |
| Drop bucket collections | `bucket.drop()` |
| Metadata collection | `bucket.filesCollection` |
| Chunk collection | `bucket.chunksCollection` |

---

### 1. Bucket construction

#### Constructor

```js
import { GridFSBucket, Mongo } from '#rawmongo';

const db = Mongo.rawDb('app');

const bucket = new GridFSBucket(db, {
  bucketName: 'uploads',
  chunkSize: 255 * 1024,
});
```

#### Options

| Option | Type | Default | Description |
|---|---:|---:|---|
| `bucketName` | `string` | `'fs'` | Prefix for the files and chunks collections. |
| `chunkSize` | `number` | `255 * 1024` | Number of bytes stored per chunk before flushing to MongoDB. |

#### Generated collection names

```txt
bucketName = 'fs'

fs.files
fs.chunks
```

```txt
bucketName = 'uploads'

uploads.files
uploads.chunks
```

Each bucket exposes the underlying collection handles:

```js
bucket.filesCollection;
bucket.chunksCollection;
```

These are normal RawMongo `Collection` instances, so you can index, query, count, and inspect them.

---

### 2. RawMongo facade integration

The most convenient application-level entry point is `Mongo.gridfs()`.

```js
const bucket = Mongo.gridfs({
  dbName: 'app',
  bucketName: 'uploads',
  chunkSize: 512 * 1024,
});
```

`Mongo.gridfs()` creates a `GridFSBucket` using the selected raw database.

#### Default database

```js
const bucket = Mongo.gridfs({ bucketName: 'uploads' });
```

#### Specific database

```js
const bucket = Mongo.gridfs({
  dbName: 'media_service',
  bucketName: 'images',
});
```

#### RawNode container

When RawMongo is registered through the RawNode service provider, the app can resolve a preconfigured bucket:

```js
const bucket = app.resolve('mongo.gridfs');
```

Use this pattern in controllers, services, jobs, and providers when you prefer dependency-injected infrastructure.

---

### 3. Upload streams

#### `openUploadStream(filename, options)`

Creates a `Writable` upload stream and generates a new `ObjectId` internally.

```js
await pipeline(
  createReadStream('./avatar.png'),
  bucket.openUploadStream('avatar.png', {
    metadata: {
      contentType: 'image/png',
    },
  })
);
```

This is useful when you only need to upload by filename and later discover the file through `bucket.find()`.

#### `openUploadStreamWithId(id, filename, options)`

Creates a `Writable` upload stream using an application-provided file id.

```js
const fileId = Mongo.objectId();

await pipeline(
  createReadStream('./avatar.png'),
  bucket.openUploadStreamWithId(fileId, 'avatar.png', {
    metadata: {
      user_id: user._id,
      contentType: 'image/png',
    },
  })
);

await users.updateOne(
  { _id: user._id },
  { $set: { avatar_file_id: fileId } }
);
```

This is the recommended production pattern when the application needs to persist the id in another document, return it in an API response, emit it in an event, or use it in an audit log.

#### Upload internals

During upload, RawMongo GridFS:

1. accumulates incoming stream data;
2. flushes full chunks once the configured `chunkSize` is reached;
3. stores each chunk as a BSON `Binary` value;
4. stores chunk metadata with `files_id` and chunk number `n`;
5. flushes the last partial chunk during stream finalization;
6. inserts the file metadata record into `<bucket>.files`.

The chunk documents use this shape:

```js
{
  files_id: fileId,
  n: 0,
  data: Binary
}
```

The file metadata document uses this shape:

```js
{
  _id: fileId,
  length: totalLength,
  chunkSize,
  uploadDate: Date,
  filename,
  metadata: options.metadata || null
}
```

---

### 4. Production upload pattern with `pipeline()`

Always prefer `pipeline()` from `node:stream/promises`.

```js
import { pipeline } from 'node:stream/promises';

await pipeline(inputStream, bucket.openUploadStreamWithId(fileId, filename, options));
```

`pipeline()` correctly propagates errors and respects stream backpressure.

#### Controller example

```js
import { pipeline } from 'node:stream/promises';
import { Mongo } from '#rawmongo';

export class UploadController {
  async store(req, res) {
    const bucket = Mongo.gridfs({ bucketName: 'uploads' });
    const fileId = Mongo.objectId();

    await pipeline(
      req,
      bucket.openUploadStreamWithId(fileId, req.headers['x-file-name'] || 'upload.bin', {
        metadata: {
          user_id: req.user._id,
          contentType: req.headers['content-type'] || 'application/octet-stream',
        },
      })
    );

    return res.json({
      id: fileId.toString(),
      ok: true,
    });
  }
}
```

Before piping user uploads, validate size, content type, authorization, and filename.

---

### 5. Download by id

#### `openDownloadStream(id)`

Returns a `Readable` stream for a file id.

```js
await pipeline(
  bucket.openDownloadStream(fileId),
  responseStream
);
```

The current implementation verifies the file metadata exists before reading chunks. If the file is missing, the stream emits a `FileNotFound` error.

#### HTTP response example

```js
import { pipeline } from 'node:stream/promises';
import { Mongo } from '#rawmongo';

export class FileController {
  async download(req, res) {
    const bucket = Mongo.gridfs({ bucketName: 'uploads' });
    const id = Mongo.objectId(req.params.id);

    const file = await bucket.filesCollection.findOne({ _id: id });
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    res.setHeader('content-type', file.metadata?.contentType || 'application/octet-stream');
    res.setHeader('content-length', String(file.length));
    res.setHeader('content-disposition', `attachment; filename="${safeDownloadName(file.filename)}"`);

    await pipeline(bucket.openDownloadStream(id), res);
  }
}

function safeDownloadName(name) {
  return String(name || 'download.bin').replace(/[\r\n"\\]/g, '_');
}
```

---

### 6. Download by filename and revision

#### `openDownloadStreamByName(filename, options)`

Downloads a file by filename. By default, it streams the latest revision.

```js
await pipeline(
  bucket.openDownloadStreamByName('avatar.png'),
  res
);
```

#### Revision semantics

| Revision | Meaning |
|---:|---|
| `0` | Original upload. |
| `1` | First revision after original. |
| `-1` | Latest revision. |
| `-2` | Previous revision before latest. |

Examples:

```js
// Original
bucket.openDownloadStreamByName('manual.pdf', { revision: 0 });

// First revision
bucket.openDownloadStreamByName('manual.pdf', { revision: 1 });

// Latest
bucket.openDownloadStreamByName('manual.pdf', { revision: -1 });

// Previous before latest
bucket.openDownloadStreamByName('manual.pdf', { revision: -2 });
```

This works by finding a matching file metadata record sorted by `uploadDate`, then streaming its chunks ordered by `n`.

---

### 7. Query file metadata

#### `find(filter, options)`

`bucket.find()` queries the bucket metadata collection and returns a RawMongo cursor.

```js
const recent = await bucket
  .find({})
  .sort({ uploadDate: -1 })
  .limit(25)
  .toArray();
```

#### Query by owner

```js
const files = await bucket
  .find({ 'metadata.user_id': user._id })
  .sort({ uploadDate: -1 })
  .toArray();
```

#### Query by tenant

```js
const files = await bucket
  .find({
    'metadata.tenant_id': tenantId,
    'metadata.visibility': 'private',
  })
  .sort({ uploadDate: -1 })
  .limit(100)
  .toArray();
```

#### Query by content type

```js
const images = await bucket
  .find({ 'metadata.contentType': { $in: ['image/png', 'image/jpeg'] } })
  .sort({ uploadDate: -1 })
  .toArray();
```

---

### 8. Rename files

#### `rename(id, newName)`

Updates the file metadata `filename` field.

```js
await bucket.rename(fileId, 'profile-picture.png');
```

If the file id does not exist, RawMongo throws:

```txt
FileNotFound: <id>
```

Renaming does not change chunks. It only updates the metadata document.

---

### 9. Delete files

#### `delete(id)`

Deletes a file metadata document and its associated chunks.

```js
await bucket.delete(fileId);
```

If the file metadata does not exist, RawMongo throws:

```txt
FileNotFound: <id>
```

#### Protected delete pattern

```js
const file = await bucket.filesCollection.findOne({
  _id: fileId,
  'metadata.user_id': req.user._id,
});

if (!file) {
  return res.status(404).json({ error: 'File not found' });
}

await bucket.delete(fileId);

return res.json({ deleted: true });
```

Do authorization checks before deleting. Never delete only by user-submitted id in a multi-user application.

---

### 10. Drop bucket collections

#### `drop()`

Drops both the bucket files collection and the bucket chunks collection.

```js
await bucket.drop();
```

The current implementation ignores missing collection errors, making it convenient for tests, resets, and idempotent teardown.

Use carefully in production.

---

### 11. Custom buckets

Custom bucket names isolate file domains.

```js
const avatars = Mongo.gridfs({ bucketName: 'avatars' });
const invoices = Mongo.gridfs({ bucketName: 'invoices' });
const exports = Mongo.gridfs({ bucketName: 'exports' });
```

Generated collections:

```txt
avatars.files
avatars.chunks
invoices.files
invoices.chunks
exports.files
exports.chunks
```

This is useful for:

- different retention rules;
- different indexes;
- different access policies;
- separating user uploads from system-generated files;
- multi-tenant isolation strategies.

---

### 12. Custom chunk size

```js
const bucket = Mongo.gridfs({
  bucketName: 'videos',
  chunkSize: 1024 * 1024,
});
```

Guidance:

| Workload | Chunk size guidance |
|---|---|
| Small images and documents | Default `255 * 1024` is usually fine. |
| Medium generated exports | `512 * 1024` can reduce chunk count. |
| Large media files | Larger chunks may reduce collection overhead. |
| Highly concurrent small files | Smaller/default chunks may keep writes responsive. |

The right value depends on file size distribution, download patterns, and deployment characteristics.

---

### 13. Recommended indexes

For production, create indexes explicitly.

```js
await bucket.filesCollection.createIndex({ filename: 1, uploadDate: -1 });
await bucket.filesCollection.createIndex({ uploadDate: -1 });
await bucket.chunksCollection.createIndex({ files_id: 1, n: 1 });
```

For user-owned files:

```js
await bucket.filesCollection.createIndex({
  'metadata.user_id': 1,
  uploadDate: -1,
});
```

For tenant-owned files:

```js
await bucket.filesCollection.createIndex({
  'metadata.tenant_id': 1,
  uploadDate: -1,
});
```

For cleanup jobs:

```js
await bucket.filesCollection.createIndex({
  'metadata.expires_at': 1,
});
```

The chunk index is especially important because downloads read chunks by `files_id` sorted by `n`.

---

### 14. Metadata design

Good metadata makes GridFS operationally useful.

Recommended metadata fields:

```js
{
  user_id,
  tenant_id,
  contentType,
  originalName,
  size,
  checksum,
  visibility,
  category,
  expires_at,
  created_by,
  source,
}
```

Example:

```js
await pipeline(
  source,
  bucket.openUploadStreamWithId(fileId, filename, {
    metadata: {
      tenant_id: tenant.id,
      user_id: user._id,
      contentType: 'application/pdf',
      originalName: filename,
      visibility: 'private',
      category: 'invoice',
      source: 'billing-service',
      created_by: user._id,
    },
  })
);
```

Use metadata to power authorization, filtering, audit trails, retention, and UI file lists.

---

### 15. Error handling

GridFS streams can fail because of missing files, network issues, database errors, aborted clients, or write failures.

Use `pipeline()` and handle errors:

```js
try {
  await pipeline(bucket.openDownloadStream(fileId), res);
} catch (err) {
  if (!res.headersSent) {
    return res.status(404).json({ error: err.message });
  }

  req.app.resolve('logger')?.error?.('[gridfs] stream failed', err);
}
```

For upload:

```js
try {
  await pipeline(req, bucket.openUploadStreamWithId(fileId, filename, options));
} catch (err) {
  await bucket.delete(fileId).catch(() => {});
  throw err;
}
```

That cleanup pattern is useful when a partial upload may have written chunks before failing.

---

### 16. Security guidance

RawMongo GridFS stores files; your application controls who may upload, find, download, rename, and delete them.

Recommended controls:

```txt
Authenticate every private upload/download route
Authorize by owner, tenant, role, or policy
Validate and normalize filenames
Do not trust client-provided content types
Limit request body size before streaming
Reject unsupported file types
Store ownership metadata
Index ownership metadata
Avoid public listing endpoints without pagination
Audit destructive operations
Never expose internal metadata that users should not see
```

#### Safe filename helper

```js
function safeFilename(input, fallback = 'file.bin') {
  const name = String(input || fallback)
    .replace(/[\r\n"\\]/g, '_')
    .replace(/\.\./g, '_')
    .trim();

  return name || fallback;
}
```

---

### 17. Performance guidance

#### Use streaming

Good:

```js
await pipeline(source, bucket.openUploadStreamWithId(fileId, filename));
await pipeline(bucket.openDownloadStream(fileId), destination);
```

Avoid loading entire files into memory before upload or download.

#### Use indexes

```js
await bucket.chunksCollection.createIndex({ files_id: 1, n: 1 });
await bucket.filesCollection.createIndex({ filename: 1, uploadDate: -1 });
```

#### Tune chunk size intentionally

Small chunks produce more documents. Large chunks reduce document count but may increase per-chunk memory and latency. Start with the default, measure, then tune.

#### Paginate metadata lists

```js
const page = await bucket
  .find({ 'metadata.tenant_id': tenantId })
  .sort({ uploadDate: -1 })
  .skip((pageNumber - 1) * perPage)
  .limit(perPage)
  .toArray();
```

#### Keep hot public assets out of GridFS

GridFS is excellent for application-owned files. For global public assets that need CDN-level caching, use dedicated static/object delivery infrastructure and keep metadata in MongoDB if needed.

---

### 18. Production recipes

#### Upload a user avatar

```js
const bucket = Mongo.gridfs({ bucketName: 'avatars' });
const fileId = Mongo.objectId();

await pipeline(
  req,
  bucket.openUploadStreamWithId(fileId, `${req.user._id}.png`, {
    metadata: {
      user_id: req.user._id,
      contentType: req.headers['content-type'] || 'image/png',
      kind: 'avatar',
    },
  })
);

await Mongo.db().users.updateOne(
  { _id: req.user._id },
  { $set: { avatar_file_id: fileId } }
);
```

#### Serve a protected avatar

```js
const bucket = Mongo.gridfs({ bucketName: 'avatars' });
const id = Mongo.objectId(req.params.id);

const file = await bucket.filesCollection.findOne({
  _id: id,
  'metadata.user_id': req.user._id,
});

if (!file) {
  return res.status(404).json({ error: 'File not found' });
}

res.setHeader('content-type', file.metadata?.contentType || 'application/octet-stream');
await pipeline(bucket.openDownloadStream(id), res);
```

#### List a user's files

```js
const files = await bucket
  .find({ 'metadata.user_id': req.user._id })
  .sort({ uploadDate: -1 })
  .limit(50)
  .toArray();

return res.json({ files });
```

#### Replace a file while keeping revisions

```js
const nextId = Mongo.objectId();

await pipeline(
  req,
  bucket.openUploadStreamWithId(nextId, 'contract.pdf', {
    metadata: {
      tenant_id: tenant.id,
      replaced_by: req.user._id,
      contentType: 'application/pdf',
    },
  })
);

// Latest version is now available by name:
// bucket.openDownloadStreamByName('contract.pdf')
```

#### Cleanup old revisions by filename

```js
const revisions = await bucket
  .find({ filename: 'contract.pdf' })
  .sort({ uploadDate: -1 })
  .skip(5)
  .toArray();

for (const file of revisions) {
  await bucket.delete(file._id);
}
```

#### Drop a bucket in tests

```js
afterEach(async () => {
  await Mongo.gridfs({ bucketName: 'test_uploads' }).drop();
});
```

---

### 19. Compatibility notes

RawMongo GridFS follows the familiar `GridFSBucket` mental model:

```txt
GridFSBucket
openUploadStream
openUploadStreamWithId
openDownloadStream
openDownloadStreamByName
find
rename
delete
drop
```

The current implementation focuses on practical stream-based file workflows. Some advanced native-driver GridFS features may not yet be present, such as byte-range download options or automatic index creation. For those workflows, use the exposed `filesCollection` and `chunksCollection` handles directly or extend `GridFSBucket` inside RawNode.

Current implementation detail: `openUploadStream(filename)` generates an id internally, but the returned `Writable` does not currently expose that id. Use `openUploadStreamWithId()` when the file id must be known by your application.

---

### 20. API reference

#### `new GridFSBucket(db, options = {})`

Creates a bucket using a RawMongo `Db` instance.

```js
const bucket = new GridFSBucket(Mongo.rawDb('app'), {
  bucketName: 'uploads',
  chunkSize: 255 * 1024,
});
```

#### `bucket.openUploadStream(filename, options = {})`

Returns a `Writable` stream and internally creates a new `ObjectId`.

```js
await pipeline(source, bucket.openUploadStream('file.bin'));
```

#### `bucket.openUploadStreamWithId(id, filename, options = {})`

Returns a `Writable` stream using the provided id.

```js
const id = Mongo.objectId();
await pipeline(source, bucket.openUploadStreamWithId(id, 'file.bin'));
```

#### `bucket.openDownloadStream(id)`

Returns a `Readable` stream for a file id.

```js
await pipeline(bucket.openDownloadStream(id), destination);
```

#### `bucket.openDownloadStreamByName(filename, options = {})`

Returns a `Readable` stream for a filename revision.

```js
await pipeline(bucket.openDownloadStreamByName('file.bin', { revision: -1 }), destination);
```

#### `bucket.find(filter = {}, options = {})`

Returns a cursor over file metadata.

```js
const files = await bucket.find({ filename: 'file.bin' }).toArray();
```

#### `bucket.rename(id, newName)`

Renames a file metadata record.

```js
await bucket.rename(id, 'new-name.bin');
```

#### `bucket.delete(id)`

Deletes metadata and chunks for a file.

```js
await bucket.delete(id);
```

#### `bucket.drop()`

Drops the bucket's metadata and chunk collections.

```js
await bucket.drop();
```

---

### Production checklist

```txt
[ ] Use openUploadStreamWithId() when the id must be known
[ ] Use pipeline() for uploads and downloads
[ ] Validate auth before uploads/downloads
[ ] Validate filename, content type, and size
[ ] Store user_id or tenant_id in metadata
[ ] Add indexes for files metadata queries
[ ] Add { files_id: 1, n: 1 } index for chunks
[ ] Handle stream errors
[ ] Cleanup partial uploads on failure when appropriate
[ ] Paginate metadata queries
[ ] Audit rename/delete/drop operations
[ ] Avoid drop() in production code paths
[ ] Close Mongo connections gracefully during shutdown
```

---

### Summary

RawMongo GridFS gives RawNode a practical, stream-first file storage system built directly on MongoDB-style files and chunks collections.

Use it when you want:

```txt
streaming uploads
streaming downloads
queryable metadata
custom buckets
revision-aware filename downloads
RawNode container integration
native RawMongo collection control
zero external storage dependency
```

The production pattern is simple:

```js
const bucket = Mongo.gridfs({ bucketName: 'uploads' });
const id = Mongo.objectId();

await pipeline(source, bucket.openUploadStreamWithId(id, 'file.bin', { metadata }));
await pipeline(bucket.openDownloadStream(id), destination);
```

RawMongo GridFS turns MongoDB into a clean, application-native file layer for private files, generated assets, user uploads, and metadata-rich document workflows.
