---
id: "rawmongo-production-topology-read-preference"
title: "Read Preference"
description: "Operate Read Preference with bounded behavior, explicit guarantees, diagnostics, and recovery guidance."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "production"
group: "production-topology"
pageType: "operation"
layer: "operations"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Read Preference

Operate Read Preference with bounded behavior, explicit guarantees, diagnostics, and recovery guidance.

> **Book:** Production & Operations  
> **Section:** Topology & Consistency  
> **Layer:** production operations  
> **Page type:** `operation`  
> **Stability:** `public`

## What it is

Production operation requires explicit topology, consistency, capacity, security, observability, deployment, recovery, and shutdown decisions. Profiles strengthen defaults but never create server capabilities that the connected topology does not provide.

Within that architecture, **Read Preference** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Treat this page as a runbook: establish preconditions, perform bounded actions, verify the outcome, and retain a rollback or recovery path.

Use this page when the application or operator needs to make a deliberate decision about read preference. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { MongoUri, parseMongoUri, ClientSession, STATES, ChangeStream, isResumableChangeStreamError } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `core/uri.js` and is included to show the current contract shape without inventing an API.

````js
if (options.minPoolSize != null && options.maxPoolSize != null && options.minPoolSize > options.maxPoolSize) {
    throw configurationError('minPoolSize cannot exceed maxPoolSize.');
  }
  if (options.maxPoolSize === 0) throw configurationError('maxPoolSize must be at least 1.');
  if (options.maxConnecting === 0) throw configurationError('maxConnecting must be at least 1.');
  if (options.readPreference === 'primary' && Array.isArray(options.readPreferenceTags) && options.readPreferenceTags.length) {
    throw configurationError('readPreferenceTags cannot be used with primary read preference.');
  }
  return options;
}

function freezeParsed(parsed) {
  const frozenOptions = Object.freeze({ ...parsed.options });
  const frozenHosts = Object.freeze(parsed.hosts.map((host) => Object.freeze({ ...host })));
  return Object.freeze({
    ...parsed,
    hosts: frozenHosts,
    options: frozenOptions,
    duplicates: Object.freeze([...(parsed.duplicates || [])]),
    optionEntries: Object.freeze([...(parsed.optionEntries || [])]),
  });
}

export function parseMongoUri(uri, options = {}) {
  const input = String(uri || '').trim();
  const match = /^(mongodb(?:\+srv)?:\/\/)([^/?#]*)(?:\/([^?#]*))?(?:\?([^#]*))?(?:#.*)?$/i.exec(input);
  if (!match) throw configurationError('MongoDB URI must start with mongodb:// or mongodb+srv://');

  const scheme = match[1].slice(0, -3).toLowerCase();
  const isSrv = scheme === 'mongodb+srv';
  const authority = match[2];
  const dbName = decode(match[3] || '', 'database name') || 'test';
  const at = authority.lastIndexOf('@');
  const userInfo = at >= 0 ? authority.slice(0, at) : '';
  const hostText = at >= 0 ? authority.slice(at + 1) : authority;
  const separator = userInfo.indexOf(':');
  const username = separator >= 0 ? decode(userInfo.slice(0, separator), 'username') : decode(userInfo, 'username');
  const password = separator >= 0 ? decode(userInfo.slice(separator + 1), 'password') : '';
  const parsedQuery = parseQuery(match[4] || '', { strict: options.strict === true, source: 'URI' });

  if (!hostText) throw configurationError('MongoDB URI must contain at least one host.');
  if (isSrv && hostText.includes(',')) throw configurationError('mongodb+srv URI must contain exactly one hostname.');
  if (isSrv && (hostText.includes(':') || net.isIP(hostText))) {
    throw configurationError('mongodb+srv URI host must be a DNS hostname without a port.');
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `MongoUri`, `parseMongoUri`, `ClientSession`, `STATES`, `ChangeStream`, `isResumableChangeStreamError`, `SingleTopologyAdapter`, `Topology`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- Schema and operational changes must be planned, bounded, observable, and verifiable before compatibility is removed.
- Leases and fencing protect ownership; stale workers must not advance durable state.

## Failure and delivery semantics

Reads, metadata operations, and local compilation can still fail because of cancellation, deadlines, selection, checkout, network, server, decode, validation, configuration, or policy errors. Preserve the RawMongo error code, phase, topology evidence, and cause when translating errors at an application boundary.

## Production considerations

- Set explicit deadlines and propagate `AbortSignal` where the public API accepts it.
- Bound pool, queue, in-flight request, message, cursor, cache, registry, and diagnostic capacities.
- Redact credentials, URIs, commands, protected fields, and tenant-sensitive values before logs or diagnostics leave the process.
- Keep discovery, manifest compilation, source scanning, and file I/O out of request hot paths.
- Close owned clients, sessions, cursors, streams, workers, Studio servers, and change streams during graceful teardown.

## Source-derived operational names

- **Errors:** `RAWMONGO_POST_ROLLBACK_ERROR`
- **Events:** `change`, `checkpointError`, `close`, `error`, `init`, `invalidate`, `observerError`, `resume`, `resumeAttempt`, `resumeTokenChanged`, `serverDescriptionChanged`, `serverError`, `serverRemoved`, `serverSelectionFailed`, `serverSelectionStarted`, `serverSelectionSucceeded`, `srvRecordDiscovery`, `streamError`, `topologyClosed`, `topologyConfigurationChanged`, `topologyDescriptionChanged`, `topologyError`, `topologyOpening`, `topologyReady`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:core/uri.js` | `MongoUri`, `parseMongoUri` | `71737eefa04c` |
| `rawmongo:driver/session.js` | `ClientSession`, `STATES` | `f03a67ad9a89` |
| `rawmongo:driver/change_stream.js` | `ChangeStream`, `isResumableChangeStreamError` | `34c7cb632d72` |
| `rawmongo:topology/topology.js` | `SingleTopologyAdapter`, `Topology` | `e7a267ac811a` |

## Related pages

- [Feature Capability Matrix](/docs/1.x/rawmongo/production/topology/feature-capability-matrix)
- [Read Concern](/docs/1.x/rawmongo/production/topology/read-concern)
