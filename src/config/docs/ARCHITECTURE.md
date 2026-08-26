# Architecture

```text
Files / JSONC / ESM / environment / remote sources / runtime patches
                              │
                              ▼
                    Deterministic layer graph
                              │
                              ▼
       Load → normalize → interpolate → transform → provenance
                              │
                              ▼
                    Mutable candidate snapshot
                              │
          ┌───────────────────┼───────────────────┐
          ▼                   ▼                   ▼
    Schema compiler     Security policy      Plugin hooks
          └───────────────────┼───────────────────┘
                              ▼
              Freeze → hash → diff → atomic commit
                              │
          ┌───────────────────┼──────────────────────┐
          ▼                   ▼                      ▼
 Callable compatibility   Advanced adapters    Enterprise views
      facade                  / manager         tenant / request
```

## Canonical ownership

`ConfigKernel` owns candidate preparation, policy, immutable publication, history, audit, metrics, plugins, secrets, and scoped views. Existing public engines remain adapters so application code does not need a rewrite.

## Hot read path

A normal read performs only:

1. A bounded path-cache lookup.
2. One immutable snapshot pointer read.
3. Property traversal.
4. An optional overlay check.

No validation, filesystem access, serialization, or asynchronous work occurs on ordinary reads.

## Commit path

Every mutation, reload, rollback, and signed patch builds a candidate away from the live snapshot. The candidate is validated and policy-checked before one pointer swap. Failed candidates never partially publish.

## Structural sharing

Transactions use immutable path updates. Only objects along a changed path are copied; unchanged branches retain identity. Schema-free commits preserve this sharing. Schema normalization may intentionally create normalized branches.

## Lifecycle

```text
new → booting → ready ↔ reloading
                 │          │
                 └────→ degraded
ready/degraded → closing → closed
```

Boot, reload, and close are single-flight. Watchers, timers, workers, sources, and plugins are owned and disposed by lifecycle boundaries.

## Distributed control plane

A coordinator signs an envelope, nodes verify and dry-run it, and rollout policy determines commit. Every envelope can bind environment, application, base version, base hash, sequence, expiry, actor, reason, and approvals. Atomic nonce claims prevent replay.
