---
id: "rawmongo-production-security-audit-integrity"
title: "Audit Integrity"
description: "Operate Audit Integrity with bounded behavior, explicit guarantees, diagnostics, and recovery guidance."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "production"
group: "production-security"
pageType: "operation"
layer: "operations"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/orm"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Audit Integrity

Operate Audit Integrity with bounded behavior, explicit guarantees, diagnostics, and recovery guidance.

> **Book:** Production & Operations  
> **Section:** Security  
> **Layer:** production operations  
> **Page type:** `operation`  
> **Stability:** `public`

## What it is

Production operation requires explicit topology, consistency, capacity, security, observability, deployment, recovery, and shutdown decisions. Profiles strengthen defaults but never create server capabilities that the connected topology does not provide.

Within that architecture, **Audit Integrity** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Treat this page as a runbook: establish preconditions, perform bounded actions, verify the outcome, and retain a rollback or recovery path.

Use this page when the application or operator needs to make a deliberate decision about audit integrity. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { AuthMechanismRegistry, MongoX509Auth, PlainAuth, ScramSHA1, ScramSHA256, createAuthMechanism } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `core/auth.js` and is included to show the current contract shape without inventing an API.

````js
zeroize(payload);
    }
  }
}

/** Bounded, freezeable first-party mechanism registry. */
export class AuthMechanismRegistry {
  constructor(options = {}) {
    this._mechanisms = new Map();
    this._frozen = false;
    this.register('SCRAM-SHA-256', (mechanismOptions) => new ScramSHA256(mechanismOptions));
    this.register('SCRAM-SHA-1', (mechanismOptions) => new ScramSHA1(mechanismOptions));
    this.register('MONGODB-X509', () => new MongoX509Auth());
    this.register('PLAIN', () => new PlainAuth());
    for (const [name, factory] of Object.entries(options.mechanisms || {})) {
      this.register(name, factory, { replace: true });
    }
    if (options.freeze === true) this.freeze();
  }

  register(name, factory, options = {}) {
    if (this._frozen) throw new RawMongoConfigurationError('Authentication mechanism registry is frozen.');
    const normalized = normalizeMechanism(name);
    if (typeof factory !== 'function') throw new TypeError('Authentication mechanism factory must be a function.');
    if (this._mechanisms.has(normalized) && options.replace !== true) {
      throw new RawMongoConfigurationError(`Authentication mechanism already registered: ${normalized}`);
    }
    this._mechanisms.set(normalized, factory);
    return this;
  }

  has(name) { return this._mechanisms.has(normalizeMechanism(name)); }
  names() { return Object.freeze(Array.from(this._mechanisms.keys())); }
  freeze() { this._frozen = true; return this; }
  create(name, options = {}) {
    const normalized = normalizeMechanism(name);
    const factory = this._mechanisms.get(normalized);
    if (!factory) throw new RawMongoConfigurationError(`Unsupported MongoDB authentication mechanism: ${normalized}`);
    const value = factory(options);
    if (!value || typeof value.execute !== 'function') {
      throw new RawMongoConfigurationError(`Authentication mechanism factory '${normalized}' did not return an execute-capable mechanism.`);
    }
    return value;
  }
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `AuthMechanismRegistry`, `MongoX509Auth`, `PlainAuth`, `ScramSHA1`, `ScramSHA256`, `createAuthMechanism`, `defaultAuthMechanisms`, `escapeUsername`, `normalizeMechanism`, `MongoTlsPolicy`, `createMongoTlsPolicy`, `DEFAULT_REDACT_FIELDS`, `commandName`, `redactCommand`, `redactObject`, `redactUri`, `redactValue`, `shouldRedactKey`.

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

- **Errors:** `RAWMONGO_DETERMINISTIC_ENCRYPTION_UNSAFE`, `RAWMONGO_FIELD_ENVELOPE_UNSUPPORTED`, `RAWMONGO_FIELD_KEY_ID_REQUIRED`, `RAWMONGO_FIELD_KEY_MISSING`, `RAWMONGO_FIELD_KEY_WEAK`, `RAWMONGO_PROTECTED_FIELD_OPERATOR_DENIED`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:core/auth.js` | `AuthMechanismRegistry`, `MongoX509Auth`, `PlainAuth`, `ScramSHA1`, `ScramSHA256`, `createAuthMechanism`, `defaultAuthMechanisms`, `escapeUsername` | `0d2ecc84ddfb` |
| `rawmongo:core/tls-policy.js` | `MongoTlsPolicy`, `createMongoTlsPolicy` | `2b9232db524e` |
| `rawmongo:utils/redact.js` | `DEFAULT_REDACT_FIELDS`, `commandName`, `redactCommand`, `redactObject`, `redactUri`, `redactValue`, `shouldRedactKey` | `b93fd3a74446` |
| `rawmongo:orm/field-protection.js` | `FieldProtector` | `87c08333125c` |

## Related pages

- [Studio Security](/docs/1.x/rawmongo/production/security/studio-security)
- [RawMongoMetrics](/docs/1.x/rawmongo/production/observability/raw-mongo-metrics)
