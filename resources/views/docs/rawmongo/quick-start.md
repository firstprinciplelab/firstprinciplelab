---
id: "rawmongo-quick-start"
title: "60-Second Quick Start"
description: "Build 60-Second Quick Start through supported, topology-aware RawMongo contracts."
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
# 60-Second Quick Start

This is the shortest complete path from a RawNode process to an acknowledged RawMongo write and a verified read.

## Requirements and topology

- A modern ESM-capable Node.js runtime.
- A real binary `#bson` mapping and the current `#rawmongo` mapping.
- `MONGO_URI` pointing to a MongoDB deployment that accepts the configured credentials.
- A standalone server or stronger topology. This example does not require transactions or change streams.

## Configure the connection

```env
MONGO_URI=mongodb://127.0.0.1:27017/rawnode_docs
MONGO_PROFILE=enterprise
```

`MONGO_URI` belongs to the database connection configuration. `MONGO_PROFILE` selects RawMongo runtime policy; it does not create capabilities that the connected MongoDB topology does not provide.

## Complete example

```js
'use strict';

import { MongoClient } from '#rawmongo';

const client = new MongoClient(process.env.MONGO_URI, {
  profile: process.env.MONGO_PROFILE || 'enterprise',
});

try {
  await client.connect();

  const collection = client
    .db('rawnode_docs')
    .collection('quick_start');

  const inserted = await collection.insertOne({
    guide: 'rawmongo',
    ready: true,
    created_at: new Date(),
  });

  const document = await collection.findOne({
    _id: inserted.insertedId,
  });

  console.log({
    acknowledged: inserted.acknowledged,
    insertedId: inserted.insertedId,
    document,
  });
} finally {
  await client.close({ force: true });
}
```

Run the file with the application import map active:

```bash
node quick-start.js
```

## Expected result

The write result contains `acknowledged` and `insertedId`. The subsequent read returns the inserted BSON document. Exact identifier formatting depends on the BSON type’s serializer; do not convert identifiers to strings before using them in RawMongo filters unless the application intentionally stores string identifiers.

## Ownership and cleanup

The `MongoClient` owns topology monitoring, pools, sessions, observability state, and the sockets created by this client. The `Db` and `Collection` handles borrow those resources. Closing the client in `finally` is part of the example’s correctness contract.

Inside a full RawNode application, the `RawMongoServiceProvider` can own the client lifecycle. In that case, resolve the configured connection from the application rather than constructing an unrelated process-global client.

## Failure behavior

A connection, selection, checkout, authentication, network, command, BSON, deadline, or policy failure remains a structured RawMongo error. A failed non-idempotent write must be interpreted together with its delivery state. In particular, `outcomeUnknown` is a reconciliation condition, not automatic permission to execute the write again.

## Next

Continue with [Configure the Default Connection](/docs/1.x/rawmongo/configuration), then compare [First Driver CRUD](/docs/1.x/rawmongo/first-driver-crud) with [First Model CRUD](/docs/1.x/rawmongo/first-model-crud).
