# Validation report

## Verified release result — 2026-07-14

The enterprise-ready tree was validated on Node.js `v22.16.0` on Linux/x64 with the following results:

- source/package checker: **67 JavaScript files**, **57 runtime import targets**, **11 public exports**, zero undeclared dependencies, zero synchronous filesystem APIs in runtime hot paths
- behavioral and contract suite: **29/29 passing**
- stability rerun: the complete 29-test suite passed **five consecutive runs**
- strict TypeScript consumer contracts: **passing** for the package root and every exported subpath
- full `npm pack` prepack gate: **passing**
- clean install from the produced tarball: **passing**
- packed-package root and subpath import smoke test: **passing**
- packed CLI `doctor` run against the deterministic Redis fixture: **13 checks passed, 0 warnings, 0 failures**
- package metadata: **zero dependencies**, **79 published files**, approximately **179 KB compressed** and **786 KB unpacked**

A representative quick microbenchmark run produced approximately:

- RESP command scatter/gather encoding: **1.91 million operations/second**
- RESP pipeline encoding: **4.59 million operations/second**
- RESP2 parser: **9.47 million operations/second**
- FastQueue push/shift pairs: **138.7 million operations/second**
- deterministic fake-server sequential round trips: **5.4 thousand operations/second**
- deterministic fake-server atomic pipelines: **40.6 thousand operations/second**

These figures are machine- and workload-specific regression measurements. They are not presented as real Redis throughput or third-party framework comparisons.

This source tree includes deterministic release gates that use only Node.js built-ins.

## Automated gates

### Source/package check

```bash
npm run check
```

Validates:

- JavaScript syntax for every source, test, CLI, tool, and benchmark file
- existence and importability of every package export target
- existence of every declaration target
- zero runtime/optional/peer dependencies
- no undeclared external imports
- CLI shebang and target existence
- no synchronous filesystem APIs in runtime hot paths

### Unit and fault-injection tests

```bash
npm run test:unit
```

Covers:

- offline queue `drop-newest`, `drop-oldest`, and overflow-error alignment
- RESP3 push/reply demultiplexing
- timeout tombstones and late replies
- atomic non-thenable pipelines
- tombstone-pressure safety reconnect
- transaction connection affinity and lease cleanup
- reference-counted Pub/Sub ownership and sharded delivery
- Cluster `MOVED`, `ASKING`, grouped pipelines, and strict routing
- Sentinel master verification and failover generation changes

### Contract tests

```bash
npm run test:contract
```

Covers:

- all package subpaths and zero-dependency metadata
- topology-neutral factories
- IPv6/URL/TLS/ACL configuration and redaction
- RESP3 and publisher bootstrap ordering
- generated commands and structured options
- namespaced tagged codecs and scan iterators
- client-tracking coalescing/invalidation
- dangerous-command denial before socket write
- context, flight recorder, metrics, health, Prometheus text
- redacted doctor report and write probe

### Type contracts

```bash
npm run check:types
```

Compiles consumer examples for the package root and every exported subpath under strict TypeScript settings.

### Microbenchmarks

```bash
npm run bench -- --quick
npm run bench -- --json --scale 1 --repeats 7
```

Measures the RawNode encoder, pipeline encoder, RESP2 parser, FastQueue, sequential fake-server round trips, atomic fake-server pipelines, and event-loop delay. It is a regression harness, not an external framework comparison.

## Scope and limitations

The included tests use `FakeRedisServer` and targeted fault injection. They validate client invariants and control-plane behavior without an external dependency.

Before production release, run an environment matrix against real infrastructure:

- supported Redis versions
- password-only and ACL authentication
- trusted and untrusted TLS certificates, mTLS, SNI, and certificate rotation
- standalone restart during each write phase
- three-master/three-replica Cluster resharding and failover
- repeated `MOVED`, `ASK`, `TRYAGAIN`, `CLUSTERDOWN`, `LOADING`, and `READONLY`
- Sentinel quorum loss, stale Sentinel responses, and master switch
- Pub/Sub reconnect and resubscription
- Streams pending reclamation, dead-letter replay, and consumer death
- script flush and Redis Function replacement
- sustained backpressure, queue overflow, timeout storms, and graceful deployment shutdown

No claim in this report substitutes for that real Redis/Cluster/Sentinel/TLS campaign.
