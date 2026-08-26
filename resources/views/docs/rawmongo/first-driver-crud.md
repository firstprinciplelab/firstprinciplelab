---
id: "rawmongo-first-driver-crud"
title: "First Driver CRUD"
description: "Build First Driver CRUD through supported, topology-aware RawMongo contracts."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "start"
group: "start"
pageType: "tutorial"
layer: "overview"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# First Driver CRUD

Use the native driver when the application needs direct MongoDB collection control, exact operation options, native result shapes, or no model conventions.

## Requirements and topology

This sequence requires a reachable MongoDB deployment and write access to the selected database. It works on a standalone server or stronger topology and does not require a transaction. The constructed `MongoClient` owns its resources and must be closed.

## Complete example

```js
'use strict';

import { MongoClient } from '#rawmongo/driver';

const client = new MongoClient(process.env.MONGO_URI, {
  profile: process.env.MONGO_PROFILE || 'enterprise',
});

try {
  await client.connect();

  const articles = client
    .db('rawnode_docs')
    .collection('articles');

  const inserted = await articles.insertOne({
    title: 'RawMongo Driver CRUD',
    status: 'draft',
    views: 0,
    created_at: new Date(),
  });

  const created = await articles.findOne({
    _id: inserted.insertedId,
  });

  const updated = await articles.updateOne(
    { _id: inserted.insertedId },
    {
      $set: { status: 'published' },
      $inc: { views: 1 },
    },
  );

  const published = await articles.findOne({
    _id: inserted.insertedId,
  });

  const removed = await articles.deleteOne({
    _id: inserted.insertedId,
  });

  console.log({ inserted, created, updated, published, removed });
} finally {
  await client.close({ force: true });
}
```

## Result shapes

RawMongo normalizes acknowledged write results while preserving raw result metadata where the operation runtime attaches it. Inspect operation-specific fields such as `insertedId`, `matchedCount`, `modifiedCount`, and `deletedCount`; do not treat every write result as the same shape.

## Correctness and failure semantics

`Db` and `Collection` handles borrow the client topology and pools. They do not own sockets and should not be “closed” independently. Cursors, sessions, streams, and change streams do have their own lifecycle and must be disposed when created.

A command failure must be interpreted with its phase and delivery state. `notAdmitted` means RawMongo knows the command did not enter the delivery path. `acknowledged` means MongoDB accepted the operation. `outcomeUnknown` means the caller must reconcile before replaying a non-idempotent mutation.

## Testing

Use `MemoryMongoClient` from `#rawmongo/testing` for deterministic offline contract tests. Use a real integration URI to certify authentication, TLS, topology selection, server behavior, write concern, retry behavior, and shutdown against the intended deployment.
