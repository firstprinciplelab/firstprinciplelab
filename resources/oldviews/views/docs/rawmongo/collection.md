---
title: Collection
description: Collection-level API surface for reads, writes, cursors, and change streams.
section: rawmongo
category: Driver
version: 1.0.0
tags: [collection, queries, writes]
---

# Collection

A `Collection` is where the day-to-day document API lives.

## Common responsibilities

- `find()` and `findOne()`
- `aggregate()`
- `insertOne()` and `insertMany()`
- `countDocuments()`
- `watch()`
```
