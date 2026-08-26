---
id: "rawmongo-bson-integer-and-decimal-types"
title: "Integer and Decimal Types"
description: "Understand Integer and Decimal Types within BSON for RawMongo Developers, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "bson"
group: "bson"
pageType: "concept"
layer: "bson"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#bson", "#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Integer and Decimal Types

Understand Integer and Decimal Types within BSON for RawMongo Developers, including topology, correctness, failure, and production behavior.

> **Book:** BSON for RawMongo  
> **Section:** BSON for RawMongo Developers  
> **Layer:** binary BSON integration  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

RawBSON is the binary substrate beneath RawMongo. These pages cover only the BSON behavior needed at the RawMongo boundary—types, size limits, ownership, segmented messages, and security budgets—while the dedicated RawBSON manual remains authoritative for the complete codec surface.

Within that architecture, **Integer and Decimal Types** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about integer and decimal types. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { assertBinaryBsonCodec, inspectBsonCodec, OP_MSG, OP_MSG_FLAGS, WireProtocol, isIovec } from '#bson';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `runtime/bson-runtime.js` and is included to show the current contract shape without inventing an API.

````js
const declaredLength = bytes.readInt32LE(0);
        const firstType = bytes[4];
        if (declaredLength !== bytes.length) {
          result = Object.freeze({ ok: false, reason: 'BSON length prefix does not match the encoded byte length', declaredLength, actualLength: bytes.length });
        } else if (bytes[bytes.length - 1] !== 0) {
          result = Object.freeze({ ok: false, reason: 'BSON document is missing its terminal null byte' });
        } else if (!VALID_ELEMENT_TYPES.has(firstType)) {
          result = Object.freeze({
            ok: false,
            reason: firstType === 0x7b
              ? 'serialize() emitted a JSON object envelope instead of BSON'
              : `serialize() emitted an invalid first BSON element type 0x${firstType.toString(16)}`,
            firstType,
          });
        } else {
          const decoded = codec.deserialize(bytes);
          if (!decoded || decoded[PROBE_KEY] !== PROBE_VALUE) {
            result = Object.freeze({ ok: false, reason: 'BSON round-trip probe did not preserve its value' });
          } else {
            result = Object.freeze({ ok: true, declaredLength, firstType });
          }
        }
      }
    }
  } catch (error) {
    result = Object.freeze({ ok: false, reason: error?.message || String(error), cause: error });
  }

  if (codec && (typeof codec === 'object' || typeof codec === 'function')) inspections.set(codec, result);
  return result;
}

export function assertBinaryBsonCodec(codec = BSON) {
  const inspection = inspectBsonCodec(codec);
  if (inspection.ok) return codec;

  throw new RawMongoConfigurationError(
    'RawMongo resolved a non-binary or test-only BSON codec. Live MongoDB OP_MSG traffic requires the RawNode BSON module. ' +
    'Do not deploy test-support/bson.js; remove the nested RawMongo workspace package or install the RawNode integration overlay at the framework root.',
    {
      phase: 'configuration',
      details: {
        reason: inspection.reason,
        expectedAlias: '#bson -> ./src/bson/index.js',
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `assertBinaryBsonCodec`, `inspectBsonCodec`, `OP_MSG`, `OP_MSG_FLAGS`, `WireProtocol`, `isIovec`, `RawMongoResourceBudgets`, `ResourceBudget`, `ResourceReservation`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- Public entrypoint and cleanup contracts remain explicit.
- Topology capabilities are verified rather than inferred from profile names.
- Queues, byte buffers, registries, cursors, and background work remain bounded in production profiles.

## Failure and delivery semantics

Reads, metadata operations, and local compilation can still fail because of cancellation, deadlines, selection, checkout, network, server, decode, validation, configuration, or policy errors. Preserve the RawMongo error code, phase, topology evidence, and cause when translating errors at an application boundary.

## Production considerations

- Set explicit deadlines and propagate `AbortSignal` where the public API accepts it.
- Bound pool, queue, in-flight request, message, cursor, cache, registry, and diagnostic capacities.
- Redact credentials, URIs, commands, protected fields, and tenant-sensitive values before logs or diagnostics leave the process.
- Keep discovery, manifest compilation, source scanning, and file I/O out of request hot paths.
- Close owned clients, sessions, cursors, streams, workers, Studio servers, and change streams during graceful teardown.

## Source-derived operational names

- **Errors:** `RAWMONGO_RESOURCE_BUDGET_EXCEEDED`, `RAWMONGO_RESOURCE_BUDGET_INVALID`, `RAWMONGO_RESOURCE_BUDGET_LEAK`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:runtime/bson-runtime.js` | `assertBinaryBsonCodec`, `inspectBsonCodec` | `49715d1835f5` |
| `rawmongo:core/protocol.js` | `OP_MSG`, `OP_MSG_FLAGS`, `WireProtocol`, `isIovec` | `fa4d06ad9056` |
| `rawmongo:core/resource-budget.js` | `RawMongoResourceBudgets`, `ResourceBudget`, `ResourceReservation` | `b81afcf1db02` |
| `bson:tsconfig.types.json` | No public symbol inferred; see source excerpt. | `4ea11d13b4a7` |

## Related pages

- [Dates and Timestamps](/docs/1.x/rawmongo/bson/dates-and-timestamps)
- [Binary and UUID Values](/docs/1.x/rawmongo/bson/binary-and-uuid-values)
