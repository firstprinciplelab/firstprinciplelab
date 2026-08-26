---
title: MongoClient
description: The primary RawMongo driver entry point for connection ownership and pooled execution.
section: rawmongo
category: Driver
version: 1.0.0
tags: [mongo-client, driver, pool]
---

# MongoClient

Use `MongoClient` when your application needs explicit control over connection lifecycle, sessions, and pooled command execution.

## Quick start

```js title="mongo-client.js" ln hl="3-7" theme="github-dark" picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();

try {
  const db = client.db();
  const users = db.collection("users");
  console.log(await users.findOne({ email: "alice@example.com" }));
} finally {
  await client.close();
}
```