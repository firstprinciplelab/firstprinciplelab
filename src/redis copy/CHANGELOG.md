# Changelog

## 2.0.0-enterprise.1

### Correctness

- Separated offline command admission from wire-reply ordering.
- Added tracked command envelopes/tickets and atomic pipeline admission.
- Added timeout/abort tombstones and late-reply disposal.
- Added RESP3 push/attribute demultiplexing.
- Added structured delivery ambiguity and retry classification.

### Transport and security

- Added TCP/TLS bootstrap state machine with ACL AUTH, HELLO, SELECT, client identity, READONLY, and client tracking.
- Added IPv6, Redis URL, `rediss://`, and Unix-socket normalization.
- Added backpressure/drain primitives and bounded queues/bytes.
- Hardened the dedicated publisher to authenticate/configure before `CLIENT REPLY OFF`.
- Added dangerous-command policy and centralized redaction.

### Isolation and topology

- Added bounded role-based connection pools.
- Made transactions connection-affine.
- Rebuilt Cluster topology generations, discovery, redirects, read policies, pipelines, and scatter/gather helpers.
- Rebuilt Sentinel quorum resolution, role verification, subscriptions, polling, and generation-aware failover.

### Developer experience

- Added generated command methods, structured SET/HSET helpers, scan iterators, namespaces, and codecs.
- Added topology-neutral factories and stable package subpaths.
- Added first-party TypeScript declarations.
- Added reference-counted Pub/Sub handles and sharded Pub/Sub.
- Added client-tracking cache, Redis Functions manager, enterprise Streams layer, and distributed primitives.

### Operations

- Added bounded metrics, Prometheus formatting, AsyncLocalStorage context, flight recorder, structured health probes, and pressure snapshots.
- Added `rawnode-redis doctor`.
- Added zero-dependency fake Redis/fault-injection testing and microbenchmarks.
- Added package, contract, and strict type release gates.
