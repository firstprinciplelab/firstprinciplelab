# Changelog

## 1.0.0 — 2026-07-11

### Added

- One authoritative execution kernel with a versioned result/event protocol.
- Fresh worker-thread isolation per test file with crash, exit, timeout, memory, message-size, and output-size supervision.
- Deterministic seeded planning, sharding, retries, bail modes, file-duration scheduling, and explicit flaky accounting.
- ESM, CommonJS, and plain-Node preload entry points.
- Fluent suites and tests, nested lifecycle hooks, conditional execution, expected failures, parameterized tests, tags, metadata, and controlled concurrency.
- Dependency-aware, scoped fixtures with deterministic reverse cleanup and module-backed configuration.
- RawNode application and HTTP/WebSocket/TCP/UDP test harnesses.
- Structured assertions, asymmetric matchers, soft assertions, promise matchers, rich diffs, and assertion-count contracts.
- Per-test mock sandboxes, spies, stubs, CJS module interception, environment isolation, network guards, and deterministic virtual time.
- Parent-owned, atomic, transactional snapshots with retry rollback and stable serialization for cyclic and modern JavaScript values.
- V8 precise coverage with correct nested-range merging, thresholds, text/JSON/LCOV/HTML output, and uncovered-line reporting.
- Async spec, dot, TAP, JSON, NDJSON, JUnit, HTML, and summary reporters.
- Reporter failure isolation, machine-output redaction, path traversal protection, and bounded artifacts.
- Plugin lifecycle with install/setup/register, boot, cleanup, rollback, duplicate detection, and a versioned context.
- Watch mode, dependency graph, changed/related/failed selection, caches, diagnostics, metrics, and built-in benchmark/load commands.
- Strict public declarations and package/export validation.
- Optional RawNode Colors adapter with a dependency-free fallback.

### Compatibility

- Preserved the original public names: `test`, `it`, `describe`, `suite`, hooks, `assert`, `mock`, `mockModule`, `stubTimers`, `toMatchSnapshot`, `benchmark`, and coverage helpers.
- Preserved CommonJS imports and preload registration.
- Preserved reporter aliases `pretty` and `default`.
- Preserved legacy configuration aliases including `testDir`, `timeout`, `coverageThreshold`, and `failOnRealNetwork`.

### Intentionally not enabled

- Batch/no-isolation/child-process execution modes.
- Non-empty multi-project configuration.
- Semantic branch instrumentation.
- Distributed, browser, mutation, and property-based execution engines.

These remain roadmap items and are rejected or documented rather than silently approximated.
