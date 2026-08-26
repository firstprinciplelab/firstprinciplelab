# Architecture

## Control plane and execution plane

RawNode Test separates coordination from test execution.

```text
                      Parent process
┌──────────────────────────────────────────────────────────────┐
│ ConfigLoader → FileDiscovery → DependencyGraph → RunPlanner  │
│                              │                               │
│                              ▼                               │
│                 Scheduler / WorkerSupervisor                 │
│                              │                               │
│          EventBus ← Result Protocol v1 → ReporterBus         │
│             │                 │                 │             │
│         metrics       SnapshotManager      CoverageMerger    │
└──────────────────────────────┬───────────────────────────────┘
                               │ structured-clone messages
                               ▼
                         File worker
┌──────────────────────────────────────────────────────────────┐
│ module collection → DSLRegistry → TestExecutor               │
│ fixtures → hooks → test → cleanup                            │
│ MockSandbox / FakeClock / guards / ResourceTracker           │
│ SnapshotClient / V8CoverageSession                           │
└──────────────────────────────────────────────────────────────┘
```

The parent owns durable state and files. Workers own user code and disposable process-global mutations.

## Authoritative responsibilities

| Responsibility | Owner |
|---|---|
| Configuration | `ConfigLoader` |
| Discovery | `FileDiscovery` |
| Static dependency selection | `DependencyGraph` |
| Ordering and shards | `RunPlanner` |
| File concurrency and retries | `Scheduler` |
| Worker lifecycle | `WorkerSupervisor` |
| Suite/test registration | `DSLRegistry` |
| Hooks, fixtures, assertions, cleanup | `TestExecutor` |
| Mock state | per-test `MockSandbox` |
| Snapshot writes | parent `SnapshotManager` |
| Coverage merge/output | parent `CoverageMerger` |
| Output | `ReporterBus` |
| v0 compatibility | `src/compat/v0` adapters |

There is no second legacy runner behind the CommonJS API.

## Result Protocol v1

Every event includes:

- schema version and run ID
- project, worker, file, suite, and test identifiers
- attempt and seed
- monotonically increasing sequence
- ISO timestamp and monotonic elapsed time
- event type and structured payload

The protocol is validated at the worker boundary. Duplicate, malformed, oversized, or out-of-order messages become infrastructure failures.

## Lifecycle

1. Load and freeze configuration.
2. Install parent-side plugins and reporters.
3. Discover and plan files.
4. Prepare parent-owned snapshot state.
5. Start a fresh worker for each file.
6. Register built-in, configured, and RawNode fixtures.
7. Load setup files and the test module.
8. Seal the DSL registry.
9. Execute selected suites, hooks, and tests.
10. Dispose test, suite, and file fixtures in reverse order.
11. Return snapshots, coverage, results, and diagnostics.
12. Commit safe snapshot changes and merge coverage.
13. Emit the terminal summary.
14. Dispose plugins, reporters, workers, and run resources.

## Isolation contract

Version 1 supports fresh worker-thread isolation per file. This creates a predictable module cache and global state boundary while retaining structured-clone communication and lower startup cost than child processes.

The framework rejects unsupported isolation strings. Batch reuse, no-isolation execution, and child-process isolation are not simulated.

## Non-blocking policy

- Discovery, caches, snapshots, artifacts, and reports use promise-based filesystem APIs.
- Large durable output is written atomically through temporary files and rename.
- User test code runs outside the parent event loop.
- Worker output and messages are bounded.
- Test and hook cancellation uses `AbortSignal` and hard worker termination as a final boundary.
- Sync filesystem use can be audited or blocked by policy.

## Failure taxonomy

A summary distinguishes:

- test and assertion failures
- hook and fixture failures
- snapshot failures
- coverage-threshold failures
- reporter failures
- worker infrastructure failures
- resource leaks
- interruptions and cancellations

This prevents a reporter error or worker crash from being mislabeled as an ordinary assertion failure.
