---
title: RawMongo Model
description: Production-grade documentation for the RawMongo Model RawMongo Model surface.
section: rawmongo-model
docPath: rawmongo/model
category: RawMongo Model
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---

# RawMongo Model

This page belongs to the RawMongo Model documentation section.

## Purpose

Document the Model layer from the perspective of runtime behavior, public API, maintainability, and production usage.

## Key points

| Topic | Notes |
| --- | --- |
| Section | `rawmongo-model` |
| Public path | `/docs/1.x/rawmongo/model` |
| Markdown view | `resources/views/docs/rawmongo/model.md` |
| Layout | `layouts/docs/rawmongo` |

## Example

```js title="model-example.js" ln theme="vs-modern" picker
import { Model } from "#rawmongo";

export class User extends Model {
  static collection = "users";
}

const user = await User.find("user_id");
```

## Summary

Replace this starter content with the source-grounded documentation for **RawMongo Model**.
