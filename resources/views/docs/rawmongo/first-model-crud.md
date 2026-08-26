---
id: "rawmongo-first-model-crud"
title: "First Model CRUD"
description: "Build First Model CRUD through supported, topology-aware RawMongo contracts."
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
# First Model CRUD

Use the ORM when document persistence should also carry model definitions, assignment policy, casts, validation, timestamps, soft deletion, identity planning, optimistic concurrency, scopes, relations, tenancy, and serialization.

## Requirements and topology

This example requires a configured RawMongo client and a writable collection. Ordinary model CRUD works on a standalone server. Transactional workflows, retryable writes, and change-stream reactions require their declared topology capabilities.

## Define and use a model

```js
'use strict';

import { MongoClient } from '#rawmongo/driver';
import { Model } from '#rawmongo/orm';

class Article extends Model {
  static collectionName = 'articles';
  static timestamps = true;
  static fillable = Object.freeze([
    'title',
    'status',
    'views',
  ]);

  static schema = Object.freeze({
    title: Object.freeze({ type: String, required: true }),
    status: Object.freeze({ type: String, default: 'draft' }),
    views: Object.freeze({ type: Number, default: 0 }),
  });
}

const client = new MongoClient(process.env.MONGO_URI, {
  profile: process.env.MONGO_PROFILE || 'enterprise',
});

try {
  await client.connect();

  Article.setClient(client);
  Article.setDatabase('rawnode_docs');

  const article = await Article.create({
    title: 'RawMongo Model CRUD',
  });

  article.set('status', 'published');
  article.increment('views', 1);
  await article.save();

  const found = await Article.findById(article.id);
  console.log(found?.toObject());

  await article.delete();
} finally {
  await client.close({ force: true });
}
```

## What the Model adds

The model instance tracks original and current document state. Persistence can compile partial atomic mutations instead of replacing the entire document. The model’s identity planner can include `_id`, tenant identity, version identity, discriminator fields, and deletion state in mutation filters.

`fillable` limits mass assignment for application input. The schema applies required/default/type behavior through the current model validator and cast pipeline. Timestamps are applied by the model lifecycle. These are application-layer contracts built on the same RawMongo driver and operation runtime used by direct collection calls.

## Ownership and cleanup

The model does not own an independent connection. `Article.setClient(client)` binds the model class to the client supplied by the application. In a full RawNode application, prefer the configured RawMongo manager or provider-owned binding so tests, requests, tenants, and shutdown do not compete through unintended process-global state.

## Failure semantics

Validation and assignment failures happen before an admitted write. A version mismatch can become a structured concurrency error. A post-save hook can fail after the write committed; RawMongo represents that as a post-commit error and must not replay the acknowledged mutation.

## Testing

Bind the model to `MemoryMongoClient` for deterministic unit tests, then run live integration tests for indexes, validators, concerns, transactions, failover, and topology-specific behavior.
