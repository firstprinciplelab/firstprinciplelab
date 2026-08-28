# Compatibility matrix

## Runtime

| Component | Support |
|---|---|
| Node.js | 20+ |
| Module system | ESM |
| Runtime dependencies | None |
| Network primitives | `node:net`, `node:tls`, Unix sockets |
| Worker offload | `node:worker_threads` |

## Redis capabilities

| Capability | Baseline | Notes |
|---|---:|---|
| RESP2 commands and pipelines | Redis 2.6+ command-dependent | Default compatibility protocol |
| ACL username/password | Redis 6+ | Password-only AUTH also supported |
| RESP3 / HELLO | Redis 6+ | Enables push demultiplexing and tracking |
| Client tracking | Redis 6+ | RESP3 recommended |
| Streams / consumer groups | Redis 5+ | Command availability varies by server version |
| XAUTOCLAIM | Redis 6.2+ | Used where configured |
| Redis Functions | Redis 7+ | `FUNCTION`, `FCALL`, `FCALL_RO` |
| Sharded Pub/Sub | Redis 7+ | `SSUBSCRIBE`, `SPUBLISH` |
| CLUSTER SHARDS | Redis 7+ | Falls back to `CLUSTER SLOTS` |
| Sentinel | Redis Sentinel protocol | Candidate verified with `ROLE` |

RawNode Redis does not emulate unsupported server commands. Optional bootstrap commands such as `CLIENT SETINFO` can be ignored when the server reports them unsupported.

## Topologies

| API | Standalone | Cluster | Sentinel |
|---|:---:|:---:|:---:|
| Commands / generated methods | Yes | Yes | Yes |
| Atomic same-node pipeline | Yes | Yes | Yes |
| Grouped multi-node pipeline | N/A | Yes | N/A |
| Transactions | Yes | Same-slot | Yes |
| Lua scripts | Yes | Slot-aware | Yes |
| Redis Functions | Yes | Node-aware | Yes |
| Streams | Yes | Slot-aware | Yes |
| Pub/Sub | Yes | Yes, including sharded | Yes |
| Namespaces / codecs | Yes | Yes | Yes |
| Metrics / health / doctor | Yes | Yes | Yes |

## API stability

The compatibility profile retains existing behavior. New defaults that materially alter command policy or lifecycle are isolated behind the enterprise profile until a future major-version migration explicitly changes them.
