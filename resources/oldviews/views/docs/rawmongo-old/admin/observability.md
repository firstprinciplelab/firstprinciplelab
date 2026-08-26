---
title: Observability
description: Monitor RawMongo Admin commands, metrics, diagnostics and operational health.
docsNode: framework.rawmongo.admin
docPath: rawmongo/admin/observability
category: RawMongo Admin
version: 1.x
toc: true
tocDepth: 4
---

# Observability

The documentation resolver selects the deeply nested `framework.rawmongo.admin`
context from `docPath` or the explicit `docsNode` value.

## Metrics

RawMongo Admin can expose bounded operational metrics without coupling the
documentation page to one hard-coded sidebar.

## Diagnostics

```js
const diagnostics = await app.resolve('rawmongo.admin').diagnostics();
```

## Runbooks

Nested navigation can continue to any depth required by the module.
