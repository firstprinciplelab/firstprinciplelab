---
title: RawMongo Schema
description: Schema declarations, setup, migration workflow, native escape hatches, invariants, and quality gates for RawMongo.
section: rawmongo-schema
docPath: rawmongo/schema
category: RawMongo Schema
sourceFile: src/rawmongo/schema/index.js
tags: [rawmongo, schema, declaration]
---

# RawMongo Schema

This page belongs to the RawMongo Schema documentation section.

::alert type="tip" title="Authoring note"
Replace this starter content with the full production chapter while keeping the front matter, section, and docPath values.
::endalert

## Purpose

Document the exact runtime behavior, public contract, edge cases, and production guidance for **Schema**.

## Recommended structure

| Section | Purpose |
| --- | --- |
| Why this matters | Explain the operational or developer problem this chapter solves. |
| Mental model | Describe where this behavior sits in the RawMongo stack. |
| Public surface | List public API, options, returns, and stability notes. |
| Examples | Add copy/paste examples with DocsCode fences. |
| Gotchas | Call out safety boundaries and non-goals. |
| Summary | End with a compact decision checklist. |

## Example

```js title="schema-example.js" ln theme="vs-modern" picker
import { Schema } from "#rawmongo";

await Schema.create("users", (collection) => {
  collection.index("email", { unique: true });
});
```
