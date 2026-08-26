---
id: "rawmongo-reliability-cache-codec-and-observer-failure-policies"
title: "Cache, Codec, and Observer Failure Policies"
description: "Understand Cache, Codec, and Observer Failure Policies within Operation Runtime & Reliability, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "reliability"
group: "reliability"
pageType: "concept"
layer: "operation-runtime"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Cache, Codec, and Observer Failure Policies

Understand Cache, Codec, and Observer Failure Policies within Operation Runtime & Reliability, including topology, correctness, failure, and production behavior.

> **Book:** Reliability  
> **Section:** Operation Runtime & Reliability  
> **Layer:** operation execution and reliability  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

The reliability kernel gives every operation one context, deadline, phase record, resource budget, delivery state, and retry decision. Correctness depends on preserving those distinctions, especially after bytes may have reached MongoDB.

Within that architecture, **Cache, Codec, and Observer Failure Policies** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about cache, codec, and observer failure policies. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { classifyCommand, commandName, createOperationContext, CommandDescriptor, CommandDescriptorRegistry, defaultCommandDescriptors } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Production and Enterprise Operations

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/088-extension-registries/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RawMongoExtensions } from '#rawmongo/extensions';

export async function main() {
    const extensions = new RawMongoExtensions();
extensions.commandMiddleware.register('audit', async (context, next) => next(context));
extensions.resultCodecs.register('uuid-view', (value) => value);
extensions.validators.register('slug', (value) => /^[a-z0-9-]+$/.test(value));
assert.equal(extensions.commandMiddleware.has('audit'), true);
extensions.freeze();
assert.throws(() => extensions.validators.register('late', () => true), /frozen/i);
print('extension-registries', extensions.snapshot());
  }

  if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `classifyCommand`, `commandName`, `createOperationContext`, `CommandDescriptor`, `CommandDescriptorRegistry`, `defaultCommandDescriptors`, `registerBuiltInCommandDescriptors`, `OperationExecutionRecord`, `OperationPhase`, `OperationExecutor`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- A database acknowledgement is authoritative and may not be replayed because later cache, codec, observer, tracing, or callback work failed.
- One operation should consume one absolute deadline and one retry budget across selection, checkout, delivery, server wait, and retry backoff.
- Retry decisions must consult command classification and delivery state, not only an error message.

## Failure and delivery semantics

| State | Meaning for application recovery |
| --- | --- |
| `notAdmitted` | RawMongo did not admit the operation to the connection write path. |
| `queued` | The operation entered an outbound queue but was not yet confirmed written. |
| `written` | Bytes were written to the transport; server execution may still be unknown. |
| `possiblyExecuted` | RawMongo has evidence that execution may have occurred. |
| `serverRejected` | MongoDB returned a rejection rather than an acknowledgement. |
| `acknowledged` | MongoDB acknowledged the operation; the database command must not be replayed because later application work failed. |
| `outcomeUnknown` | RawMongo cannot determine the final database outcome; recovery requires idempotency or reconciliation. |

For `possiblyExecuted` or `outcomeUnknown`, recover through idempotency, reconciliation, a durable operation record, or a domain-specific lookup. Do not translate uncertainty into an automatic duplicate write.

## Production considerations

- Set explicit deadlines and propagate `AbortSignal` where the public API accepts it.
- Bound pool, queue, in-flight request, message, cursor, cache, registry, and diagnostic capacities.
- Redact credentials, URIs, commands, protected fields, and tenant-sensitive values before logs or diagnostics leave the process.
- Keep discovery, manifest compilation, source scanning, and file I/O out of request hot paths.
- Close owned clients, sessions, cursors, streams, workers, Studio servers, and change streams during graceful teardown.

## Source-derived operational names

- **Errors:** `RAWMONGO_COMMAND_ALIAS_DUPLICATE`, `RAWMONGO_COMMAND_DESCRIPTOR_DUPLICATE`, `RAWMONGO_COMMAND_DESCRIPTOR_INVALID`, `RAWMONGO_COMMAND_DESCRIPTOR_REQUIRED`, `RAWMONGO_COMMAND_REGISTRY_FROZEN`, `RAWMONGO_COMMAND_REGISTRY_LIMIT`
- **Events:** `observerError`

## Testing

```bash
node --check resources/docs/rawmongo/examples/088-extension-registries/index.js
node resources/docs/rawmongo/examples/088-extension-registries/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:core/operation-context.js` | `classifyCommand`, `commandName`, `createOperationContext` | `553ddcdac6d9` |
| `rawmongo:core/command-descriptor.js` | `CommandDescriptor`, `CommandDescriptorRegistry`, `defaultCommandDescriptors`, `registerBuiltInCommandDescriptors` | `b90c3fb3370b` |
| `rawmongo:core/operation-state.js` | `OperationExecutionRecord`, `OperationPhase` | `b65b60ef69e3` |
| `rawmongo:operations/executor.js` | `OperationExecutor` | `a388feab85b8` |

## Related pages

- [Post-Acknowledgement Coordination](/docs/1.x/rawmongo/reliability/post-acknowledgement-coordination)
- [Destructive Intent](/docs/1.x/rawmongo/reliability/destructive-intent)
