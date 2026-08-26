---
id: "rawmongo-data-studio-server-studio-api-endpoints"
title: "Studio API Endpoints"
description: "Operate Studio API Endpoints with bounded behavior, explicit guarantees, diagnostics, and recovery guidance."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "studio"
group: "studio-server"
pageType: "operation"
layer: "studio"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/studio"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Studio API Endpoints

Operate Studio API Endpoints with bounded behavior, explicit guarantees, diagnostics, and recovery guidance.

> **Book:** Data Studio  
> **Section:** Local Studio Server  
> **Layer:** Data Studio control plane  
> **Page type:** `operation`  
> **Stability:** `public`

## What it is

Data Studio is a design and operational control plane over RawMongo. It discovers definitions, compiles manifests, analyzes models and schemas, previews factories and seeds, plans migrations, inspects caches and outboxes, and exposes a guarded local server.

Within that architecture, **Studio API Endpoints** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Treat this page as a runbook: establish preconditions, perform bounded actions, verify the outcome, and retain a rollback or recovery path.

Use this page when the application or operator needs to make a deliberate decision about studio api endpoints. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { DataStudioServer, DataStudioViewModel, Server, SingleTopologyAdapter, Topology } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `studio/preview/DataStudioServer.js` and is included to show the current contract shape without inventing an API.

````js
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { integer, secureEqual, token } from '../support/index.js';

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

export class DataStudioServer {
  constructor(options = {}) {
    this.manager = options.manager;
    this.host = options.host || '127.0.0.1';
    this.port = integer(options.port, 0, { min: 0, max: 65535 });
    this.token = options.token || token(24);
    this.readOnly = options.readOnly !== false;
    this.allowRemote = options.allowRemote === true;
    this.server = null;
    this.transportGuard = options.transportGuard || null;
  }

  async start(options = {}) {
    if (this.server) return this.address();
    if (!this.allowRemote && !LOOPBACK.has(this.host)) {
      throw new Error('Data Studio remote binding is disabled. Bind to loopback or explicitly enable DATA_STUDIO_ALLOW_REMOTE.');
    }

    const guard = this.transportGuard || await loadTransportGuard();
    guard?.(this.manager?.app, 'data-studio.listen', {
      owner: 'command',
      automatic: false,
      host: this.host,
      port: this.port,
    });

    this.server = http.createServer((req, res) => this.handle(req, res));
    this.server.keepAliveTimeout = 5_000;
    this.server.headersTimeout = 10_000;
    this.server.requestTimeout = 15_000;
    this.server.maxRequestsPerSocket = 1_000;

    await new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(this.port, this.host, resolve);
    });

    options.signal?.addEventListener?.(
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `DataStudioServer`, `DataStudioViewModel`, `Server`, `SingleTopologyAdapter`, `Topology`.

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

- **Events:** `serverClosed`, `serverDescriptionChanged`, `serverError`, `serverHeartbeatFailed`, `serverHeartbeatSucceeded`, `serverOpening`, `serverRemoved`, `serverSelectionFailed`, `serverSelectionStarted`, `serverSelectionSucceeded`, `srvRecordDiscovery`, `topologyClosed`, `topologyConfigurationChanged`, `topologyDescriptionChanged`, `topologyError`, `topologyOpening`, `topologyReady`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:studio/preview/DataStudioServer.js` | `DataStudioServer` | `057ddca2f4ed` |
| `rawmongo:studio/preview/DataStudioViewModel.js` | `DataStudioViewModel` | `f5d65cbbd537` |
| `rawmongo:topology/server.js` | `Server` | `72bbc28acfb1` |
| `rawmongo:topology/topology.js` | `SingleTopologyAdapter`, `Topology` | `e7a267ac811a` |

## Related pages

- [Mutation Authorization](/docs/1.x/rawmongo/data-studio/server/mutation-authorization)
- [Studio Shutdown](/docs/1.x/rawmongo/data-studio/server/studio-shutdown)
