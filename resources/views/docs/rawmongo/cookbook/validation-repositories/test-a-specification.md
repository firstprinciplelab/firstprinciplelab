---
id: "rawmongo-cookbook-validation-repositories-test-a-specification"
title: "Test a specification"
description: "Complete Test a specification through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "cookbook"
group: "cookbook-validation"
pageType: "how-to"
layer: "cookbook"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/orm"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Test a specification

Complete Test a specification through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Validation & Repository Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Test a specification** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about test a specification. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Validator, MongoRepository, TenantMongoRepository, assertBinaryBsonCodec, inspectBsonCodec } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `orm/validator.js` and is included to show the current contract shape without inventing an API.

````js
`Validation Error: '${pathPrefix + path}' length must be <= ${rule.maxlength}`
          );
      }

      // Regex (Strings)
      if (rule.match && typeof value === "string") {
        if (!rule.match.test(value)) {
          throw new Error(`Validation Error: '${pathPrefix + path}' format is invalid.`);
        }
      }

      // Custom validate. Promise-returning validators are rejected from the
      // synchronous API instead of being accidentally treated as truthy.
      if (rule.validate && options.skipCustomValidation !== true) {
        const validator = typeof rule.validate === "function"
          ? rule.validate
          : (isPlainObject(rule.validate) ? rule.validate.validator : null);
        if (typeof validator === "function") {
          const ok = validator(value, out);
          if (ok && typeof ok.then === "function") {
            throw new Error(`Validation Error: '${pathPrefix + path}' uses an async validator. Call validateAsync().`);
          }
          if (ok === false) {
            const message = isPlainObject(rule.validate) ? rule.validate.message : null;
            const msg = typeof message === "function" ? message({ path: pathPrefix + path, value }) : message;
            throw new Error(msg || `Validation Error: '${pathPrefix + path}' is invalid.`);
          }
        }
      }
    }

    return out;
  }


  static async validateAsync(doc, schema, options = {}) {
    const out = this.validate(doc, schema, { ...options, skipCustomValidation: true });
    const compiled = this.compile(schema);
    if (!compiled) return out;
    const pathPrefix = options.pathPrefix || "";
    const signal = options.signal;
    const deadlineAt = options.deadlineAt || (options.deadlineMS > 0 ? Date.now() + Number(options.deadlineMS) : 0);
    for (const { path, rule } of compiled.entries) {
      if (signal?.aborted) throw signal.reason || new Error("Validation aborted.");
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `Validator`, `MongoRepository`, `TenantMongoRepository`, `assertBinaryBsonCodec`, `inspectBsonCodec`.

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

- **Errors:** `RAWMONGO_VALIDATION_ARRAY_LIMIT`, `RAWMONGO_VALIDATION_BLOCKED_KEY`, `RAWMONGO_VALIDATION_CYCLE`, `RAWMONGO_VALIDATION_DEPTH`, `RAWMONGO_VALIDATION_ERROR`, `RAWMONGO_VALIDATION_GETTER`, `RAWMONGO_VALIDATION_INPUT_LIMIT`, `RAWMONGO_VALIDATION_KEY_LIMIT`, `RAWMONGO_VALIDATION_STRING_LIMIT`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/validator.js` | `Validator` | `4d94410b766e` |
| `rawmongo:orm/repository.js` | `MongoRepository`, `TenantMongoRepository` | `75ebadeeeb29` |
| `rawmongo:runtime/bson-runtime.js` | `assertBinaryBsonCodec`, `inspectBsonCodec` | `49715d1835f5` |
| `rawmongo:tools/run-tests.js` | No public symbol inferred; see source excerpt. | `4d5fef95fe4b` |

## Related pages

- [Create a tenant repository](/docs/1.x/rawmongo/cookbook/validation-repositories/create-a-tenant-repository)
- [Cache a model query](/docs/1.x/rawmongo/cookbook/cache/cache-a-model-query)
