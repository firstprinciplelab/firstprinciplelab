# Architecture

```text
Historical facade / focused Hash / functional core / LegacyHash
                              │
                              ▼
                         HashManager
                              │
       ┌──────────────────────┼──────────────────────┐
       ▼                      ▼                      ▼
 PasswordService         DigestService           MacService
       │                      │                      │
       ├─ PolicyRegistry      ├─ CanonicalEncoder    ├─ CanonicalEncoder
       ├─ PepperKeyring       ├─ pipeline            └─ domain separation
       ├─ PHC/Legacy codecs   └─ byte/deadline caps
       └─ DriverRegistry
              │
              ▼
         KdfExecutor
              │
       ┌──────┴──────┐
       ▼             ▼
 async node:crypto  reusable workers
       └──────┬──────┘
              ▼
         KdfScheduler
```

## Dependency direction

Adapters depend on the runtime. The runtime does not import the root facade. This removes the historical circular ownership and guarantees one policy, keyring, scheduler, and observability state per application instance.

## Password flow

1. Resolve an immutable policy.
2. Validate creation parameters or parse and bound a stored record.
3. Resolve a bounded pepper candidate set.
4. Apply the exact profile-specific input preprocessing.
5. Submit owned secret buffers to `KdfScheduler`.
6. Execute through asynchronous native crypto or a reusable worker.
7. Compare in constant time.
8. Wipe temporary buffers.
9. Emit safe metrics, events, hooks, and audit metadata.
10. Return a frozen verification result.

## Compatibility flow

The adapter chooses a compatibility profile. The same password service then executes the operation. Historical behavior is represented as data—normalization, input mode, pepper mode, parameters, and canonicalizer—rather than copied implementations.

## Lifecycle

`dispose({ drain, timeoutMs })` stops admission, drains or rejects queues, cancels workers at the deadline, disposes plugins, wipes local pepper keys, emits close hooks, and removes listeners. `Symbol.asyncDispose` is implemented for modern resource-management syntax.
