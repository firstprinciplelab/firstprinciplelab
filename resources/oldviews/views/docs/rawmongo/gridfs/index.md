---
title: GridFSBucket
description: Stream large files into MongoDB using RawMongo's zero-dependency GridFSBucket for uploads, downloads, metadata, revisions, and production file workflows.
section: rawmongo-gridfs
docPath: 1.x/rawmongo/gridfs/introduction
category: GridFS Bucket
chapter: 1
sourceFile: src/rawmongo/gridfs/bucket.js
tags: [rawmongo, admin, driver]
---


**RawMongo GridFS** is RawNode's production-ready large-file storage layer for MongoDB-backed applications. It gives you a clean `GridFSBucket` API for storing files as chunked binary documents, tracking metadata in a file registry, streaming downloads back to clients, and managing file lifecycle directly through RawMongo.

Use it when files are part of your application domain: user avatars, private documents, generated exports, invoice PDFs, uploads, media attachments, backups, and any file that should live next to your MongoDB data model.

```js picker
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Mongo } from '#rawmongo';

await Mongo.connect(process.env.MONGO_URI, { dbName: 'app' });

const bucket = Mongo.gridfs({ bucketName: 'uploads' });

const fileId = Mongo.objectId();

await pipeline(
  createReadStream('./avatar.png'),
  bucket.openUploadStreamWithId(fileId, 'avatar.png', {
    metadata: {
      user_id: Mongo.objectId('662a44d9f130000000000001'),
      contentType: 'image/png',
      visibility: 'private',
    },
  })
);

await pipeline(
  bucket.openDownloadStream(fileId),
  createWriteStream('./avatar-copy.png')
);
```

RawMongo GridFS is designed to feel familiar to developers coming from MongoDB's native GridFS model while staying RawNode-native: ESM-first, stream-based, low-dependency, and easy to use through the `Mongo` facade or the RawNode container.

---

### Definition

**GridFSBucket** is a RawMongo class that stores large files by splitting binary content into fixed-size chunks and recording file metadata separately.

By default, each bucket uses two collections:

```txt
<bucketName>.files   // file metadata
<bucketName>.chunks  // binary chunks
```

For the default bucket name `fs`, RawMongo stores:

```txt
fs.files
fs.chunks
```

For a bucket named `uploads`, RawMongo stores:

```txt
uploads.files
uploads.chunks
```

The default chunk size is `255 * 1024` bytes, matching the traditional GridFS default. You can override it per bucket.

```js picker
const bucket = Mongo.gridfs({
  bucketName: 'media',
  chunkSize: 512 * 1024,
});
```

---

### Why RawMongo GridFS

RawMongo GridFS is built for teams that want file storage to be **simple, streamed, queryable, and database-native**.

#### Strongest selling points

| Capability | What it gives you |
|---|---|
| **Stream-based uploads** | Upload files through Node.js `Writable` streams instead of loading whole files into memory. |
| **Stream-based downloads** | Serve files through Node.js `Readable` streams and `pipeline()` for proper backpressure. |
| **GridFS-style collections** | Store metadata in `<bucket>.files` and binary chunks in `<bucket>.chunks`. |
| **Custom buckets** | Separate avatars, documents, media, backups, exports, and tenant files. |
| **Custom chunk sizes** | Tune storage behavior for small, medium, or large files. |
| **Metadata-first design** | Attach app-level metadata like `user_id`, `contentType`, `visibility`, `checksum`, or `tenant_id`. |
| **Revision-aware downloads** | Download the latest, original, or numbered revision by filename. |
| **Native RawMongo collections** | Query, index, rename, delete, and drop bucket data using RawMongo collections. |
| **RawNode integration** | Resolve `mongo.gridfs` from the container or use `Mongo.gridfs()` directly. |
| **Zero external file-storage dependency** | Built with Node.js streams, BSON binary data, and RawMongo primitives. |

---

### The shortest useful example

#### Upload a file

```js picker
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Mongo } from '#rawmongo';

const bucket = Mongo.gridfs({ bucketName: 'uploads' });
const fileId = Mongo.objectId();

await pipeline(
  createReadStream('./report.pdf'),
  bucket.openUploadStreamWithId(fileId, 'report.pdf', {
    metadata: {
      contentType: 'application/pdf',
      uploadedBy: 'admin',
    },
  })
);

console.log('Stored file:', fileId.toString());
```

#### Download a file

```js picker
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';

await pipeline(
  bucket.openDownloadStream(fileId),
  createWriteStream('./report-copy.pdf')
);
```

#### Download latest file revision by filename

```js picker
await pipeline(
  bucket.openDownloadStreamByName('report.pdf'),
  createWriteStream('./latest-report.pdf')
);
```

---

### Access patterns

#### Through the RawMongo facade

```js picker
const bucket = Mongo.gridfs({
  dbName: 'app',
  bucketName: 'uploads',
});
```

This is the recommended application-level entry point.

#### Through a raw database

```js picker
import { GridFSBucket, Mongo } from '#rawmongo';

const db = Mongo.rawDb('app');
const bucket = new GridFSBucket(db, { bucketName: 'uploads' });
```

Use this when you want explicit control over the database instance.

#### Through the RawNode container

```js picker
const bucket = app.resolve('mongo.gridfs');
```

Use this inside services, controllers, jobs, or providers when RawMongo is booted by the framework.

---

### Uploads are streams

RawMongo GridFS upload methods return a Node.js `Writable` stream.

```js picker
const upload = bucket.openUploadStreamWithId(fileId, 'avatar.png', {
  metadata: { contentType: 'image/png' },
});

await pipeline(readableSource, upload);
```

RawMongo accumulates incoming bytes until the configured chunk size is reached, stores each chunk in the bucket's chunk collection, and writes the file metadata record when the stream finishes.

#### Production note about file ids

`openUploadStream(filename)` generates an id internally.

```js picker
const upload = bucket.openUploadStream('avatar.png');
```

For production workflows where you need to store, return, or audit the file id, prefer this pattern:

```js picker
const fileId = Mongo.objectId();

await pipeline(
  readableSource,
  bucket.openUploadStreamWithId(fileId, 'avatar.png', options)
);

return { fileId };
```

That keeps the id available to your controller, model, event, audit log, or API response.

---

### Downloads are streams

RawMongo GridFS download methods return a Node.js `Readable` stream.

```js picker
const download = bucket.openDownloadStream(fileId);
await pipeline(download, writableTarget);
```

The stream verifies the file metadata exists, reads chunks ordered by chunk number, pushes binary data to the consumer, and ends when no chunks remain.

#### HTTP response example

```js picker
import { pipeline } from 'node:stream/promises';
import { Mongo } from '#rawmongo';

export class FileController {
  async show(req, res) {
    const bucket = Mongo.gridfs({ bucketName: 'uploads' });
    const id = Mongo.objectId(req.params.id);

    res.setHeader('content-type', 'application/octet-stream');

    await pipeline(
      bucket.openDownloadStream(id),
      res
    );
  }
}
```

---

### Metadata is first-class

Every uploaded file can include metadata.

```js picker
await pipeline(
  createReadStream('./contract.pdf'),
  bucket.openUploadStreamWithId(fileId, 'contract.pdf', {
    metadata: {
      tenant_id: 'tenant_001',
      user_id: user._id,
      contentType: 'application/pdf',
      originalName: 'contract-final.pdf',
      tags: ['legal', 'signed'],
      visibility: 'private',
    },
  })
);
```

Query metadata through `bucket.find()`:

```js picker
const files = await bucket
  .find({
    'metadata.tenant_id': 'tenant_001',
    'metadata.visibility': 'private',
  })
  .sort({ uploadDate: -1 })
  .limit(50)
  .toArray();
```

This makes GridFS more than storage. It becomes searchable application file infrastructure.

---

### File lifecycle management

#### Rename a file

```js picker
await bucket.rename(fileId, 'avatar-v2.png');
```

#### Delete a file and its chunks

```js picker
await bucket.delete(fileId);
```

#### List files

```js picker
const files = await bucket
  .find({ filename: 'avatar.png' })
  .sort({ uploadDate: -1 })
  .toArray();
```

#### Drop the entire bucket

```js picker
await bucket.drop();
```

Use `drop()` carefully. It removes both the bucket metadata collection and the bucket chunk collection.

---

### Revision-aware downloads

`openDownloadStreamByName(filename)` downloads the latest revision by default.

```js picker
await pipeline(
  bucket.openDownloadStreamByName('manual.pdf'),
  res
);
```

You can select a revision:

```js picker
// Original upload
bucket.openDownloadStreamByName('manual.pdf', { revision: 0 });

// First revision after original
bucket.openDownloadStreamByName('manual.pdf', { revision: 1 });

// Latest revision
bucket.openDownloadStreamByName('manual.pdf', { revision: -1 });

// Previous revision before latest
bucket.openDownloadStreamByName('manual.pdf', { revision: -2 });
```

This is useful when your application allows replacing a file without losing earlier uploads.

---

### Recommended production indexes

For production buckets, add indexes that match your access patterns.

```js picker
const bucket = Mongo.gridfs({ bucketName: 'uploads' });

await bucket.filesCollection.createIndex({ filename: 1, uploadDate: -1 });
await bucket.filesCollection.createIndex({ 'metadata.user_id': 1, uploadDate: -1 });
await bucket.filesCollection.createIndex({ 'metadata.tenant_id': 1, uploadDate: -1 });
await bucket.chunksCollection.createIndex({ files_id: 1, n: 1 });
```

The most important chunk index is:

```js picker
{ files_id: 1, n: 1 }
```

That supports ordered chunk reads for downloads.

---

### When to use GridFS

Use RawMongo GridFS when:

- files belong to your domain model;
- access needs authentication or authorization;
- metadata queries matter;
- you want MongoDB-backed file lifecycle management;
- you need upload/download streams instead of whole-file buffering;
- files should be versioned or discoverable inside the database.

Use external object storage or a CDN when:

- files are very large public static assets;
- edge caching is the primary requirement;
- global public delivery is more important than database-local metadata;
- you need specialized media transcoding or object lifecycle features.

RawMongo GridFS is especially strong for **private, application-owned, metadata-rich files**.

---

### Production posture

RawMongo GridFS should be used with the same operational discipline as any file storage system.

Recommended controls:

```txt
Validate filename and content type
Enforce maximum upload size before piping
Store owner/tenant metadata
Index metadata used by authorization checks
Use private routes for protected downloads
Stream with pipeline() for backpressure
Handle stream errors
Audit uploads, downloads, renames, and deletes
Close RawMongo gracefully during shutdown
```

---

### API snapshot

```txt
new GridFSBucket(db, options)

bucket.openUploadStream(filename, options)
bucket.openUploadStreamWithId(id, filename, options)

bucket.openDownloadStream(id)
bucket.openDownloadStreamByName(filename, options)

bucket.find(filter, options)
bucket.rename(id, newName)
bucket.delete(id)
bucket.drop()
```

---

### Summary

RawMongo GridFS gives RawNode applications a clean, stream-first, database-native file storage layer.

It is simple enough for quick uploads, strong enough for enterprise workflows, and flexible enough to power private documents, user files, media attachments, generated exports, and internal file infrastructure directly from MongoDB.

```js picker
const bucket = Mongo.gridfs({ bucketName: 'uploads' });
const fileId = Mongo.objectId();

await pipeline(source, bucket.openUploadStreamWithId(fileId, 'file.bin'));
await pipeline(bucket.openDownloadStream(fileId), destination);
```

That is the core promise: **stream files in, stream files out, keep metadata queryable, and stay fully inside the RawNode + RawMongo ecosystem.**
