# Validation

This release is validated as a compatibility-preserving upgrade of the uploaded 24-file RawNode TCP bundle.

## Deterministic release gates

| Gate | Result |
|---|---:|
| Node.js tests | 55 passed, 0 failed |
| JavaScript syntax | 160 files passed |
| Runtime import scan | 134 modules passed |
| Public export scan | 27 importable subpaths passed |
| TypeScript declarations | Passed with strict NodeNext resolution |
| Synchronous hot-path scan | Passed |
| Zero runtime dependency contract | Passed |
| `npm run prepack` | Passed |
| CLI doctor | Passed |
| Protocol command | Passed |

The suite covers compatibility exports, plain and secure clients, ACKs, rooms, RPC, V1/V2/V3 frames, typed compression, worker ownership, ingress and outbound capacity, hybrid and secure-hybrid classification, TLS initialization and sessions, PROXY v1/v2, cluster transports, distributed presence, manager/provider/facade integration, diagnostics, metrics, file streaming, authentication deadlines, heartbeats, cancellation, and externally accepted Duplex streams.

## Local benchmark observation

The built-in loopback ACK scenario ran with 1,000 operations, concurrency 16, and a 16-byte payload. In this container it observed approximately 1,940 operations per second.

This is a smoke observation for regression detection. It is not a cross-framework or production performance claim.

## Packaging qualification

Release artifacts are reconstructed and retested from:

- The complete source ZIP
- The baseline-plus-patch output
- The npm tarball's public export surfaces

The package contains no runtime, optional, or peer dependencies.

## Remaining deployment qualification

Deterministic local tests cannot replace infrastructure qualification. Before production rollout, validate:

- The target operating system's socket and file-descriptor limits
- Production TLS chains, mTLS identities, SNI, and certificate rotation
- Real load balancer and PROXY protocol behavior
- Multi-process rolling restart and drain behavior
- Real RawNode Redis Pub/Sub and Streams failover
- Network delay, resets, slow readers, and fragmented packets
- Long-duration RSS, heap, worker, and event-loop-delay stability
