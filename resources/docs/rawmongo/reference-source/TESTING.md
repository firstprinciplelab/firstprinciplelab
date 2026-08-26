# RawMongo Cookbook Testing and Validation

## Offline test layers

1. **Source checks** — every JavaScript module is parsed with Node.
2. **Import checks** — public aliases, all examples and application entrypoints are imported.
3. **Package-surface checks** — reflected public symbols and subpaths are checked.
4. **Zero-dependency checks** — dependency fields are inspected across package manifests.
5. **Vendor enterprise tests** — the current RawMongo offline enterprise test set is executed.
6. **Cookbook contracts** — 35 handbook sections, exactly 100 examples and three applications are asserted.
7. **Failure injection** — delivery, post-ack, memory, checksum, audit, write-plan and scripted transport invariants.
8. **Active handles** — owned clients and observability runtimes close cleanly.
9. **Application tests** — article, commerce and operations workflows execute against memory adapters.

## Commands

```bash
node tools/check-source.mjs
node tools/check-imports.mjs
node tools/check-package-surface.mjs
node tools/check-zero-deps.mjs
node tools/run-examples.mjs
node --test tests/offline/*.test.mjs
node --test tests/integration/*.test.mjs
node tools/validate.mjs
node tools/build-manifest.mjs
```

## Topology-gated integration matrix

| Suite | Variable | Capability |
|---|---|---|
| `standalone.test.mjs` | `RAWMONGO_INTEGRATION_URI` or `MONGO_URI` | CRUD and deep health/readiness. |
| `replica-set.test.mjs` | `RAWMONGO_REPLICA_SET_URI` | Transactions and replica-set capabilities. |
| `sharded.test.mjs` | `RAWMONGO_SHARDED_URI` | Mongos topology and majority writes. |
| `tls-auth.test.mjs` | `RAWMONGO_TLS_URI` or `RAWMONGO_AUTH_URI` | Authenticated/TLS ping with explicit trust material. |

A skipped integration test is not a pass. The validation report records it as an external requirement.

## Memory and scripted APIs

- `MemoryMongoClient`, `MemoryDb`, `MemoryCollection`, `MemoryCursor`: deterministic application and ORM tests.
- `ScriptedConnection`: ordered success/failure transport scripts.
- `FakeClock`: deadline, lease and retry timing tests.

Memory implementations model the documented testing contract, not every server-side query planner, topology or wire behavior. Live tests remain required before a production release.
