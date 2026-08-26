# Architecture

## Runtime lanes

RawNode BSON 2 has two codec lanes behind one API.

```text
Public API / BsonRuntime
        │
        ├── compatibility fast lane
        │     ├── private 17 MiB scratch buffer
        │     ├── recursive v1-compatible codec
        │     ├── reentrancy guard
        │     └── automatic iterative fallback
        │
        └── hardened iterative lane
              ├── explicit traversal frames
              ├── BsonBudget
              ├── AccessorPolicy
              ├── duplicate-key and array policy
              ├── growable ByteArena lease
              └── structured errors and metrics
```

The compatibility lane preserves ordinary v1 throughput and bytes. It never shares its active scratch buffer with a nested serialization. Stack exhaustion or capacity pressure triggers the iterative arena-backed lane.

## Iterative traversal

The iterative serializer stores open containers as frames containing the current source, iterator or key cursor, document-size patch offset, depth, path, and close callback. Opening a nested document pushes a frame; closing it writes the terminator and patches the length.

The iterative decoder applies the same principle to containing-document boundaries and assignment callbacks. Depth is therefore a policy decision rather than a JavaScript call-stack limit.

The size calculator uses matching value rules and frame traversal. Release tests compare every calculated size with encoded output across generated documents.

## Memory and ownership

```text
ByteArena
  ├── power-of-two / MiB-aligned bins
  ├── max lease bytes
  ├── max retained bytes
  ├── max buffers per bin
  ├── optional zero-on-release
  └── allocation/reuse/grow/drop counters
```

`serialize()` returns owned bytes. `serializeLeased()` returns a `BsonBufferLease`. The lease exposes only the written subarray and returns its capacity to the arena on release.

Document views may borrow source bytes. Ownership extension is explicit through `retain()` or `toOwnedBuffer()`.

## Lazy views

`BsonDocumentView` uses the existing on-demand element parser to build compact descriptors:

```text
[type, nameOffset, nameLength, valueOffset, valueLength]
```

Field lookup does not deserialize unrelated fields. A selected nested object can become another view. Full materialization is cached only after `toObject()`.

## Workers

`CodecWorkerPool` is created lazily. It has a fixed worker count, bounded queue, per-operation timeout, structured failure propagation, and abort support. BSON wrapper graphs use canonical Extended JSON when structured clone would lose prototypes. Custom application `toBSON()` functions stay on the main thread.

## Observability

`BsonMetrics` records encoded and decoded documents and bytes, copies, zero-copy bytes, direct writes, arena activity, shape-cache activity, lazy views/materializations, worker offloads, errors, limit rejections, UTF-8 failures, and operation latency.

`BsonHealth` reports runtime, arena, worker, and cache state. Metrics can be exported in Prometheus text format without a runtime dependency.

## Framework integration

`BsonServiceProvider` binds:

```text
bson
bson.encoder
bson.decoder
bson.metrics
bson.health
bson.rawmongo
```

It also registers provider-owned Console commands and closes RawMongo and worker resources during teardown.
