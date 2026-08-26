# Changelog

## 1.1.0 — 2026-07-10 — Enterprise runtime

### Added

- Instance-scoped `ColorsRuntime` and immutable configuration profiles.
- Interned style-chain DAG and compiled pipeline cache.
- Structured `StyledText` representation.
- ANSI, plain-text, HTML, and token renderers.
- Safe and strict terminal security profiles.
- Semantic theme registry with inheritance and validation.
- Ordered, disposable plugin manager and hook bus.
- Bounded terminal writer, backpressure handling, frame coalescing, cursor ownership, screen diffing, and managed lifecycle.
- Production progress, spinner, table, box, and dashboard components.
- Metrics, health snapshots, Prometheus output, and doctor diagnostics.
- Data-source abstractions with timeout, abort, and response-size controls.
- First-party test doubles and TypeScript declarations.
- Artisan-like CLI commands for diagnostics, capabilities, inspection, themes, demos, and benchmarks.
- Explicit package export map.

### Fixed

- Proxy invariant failures on non-configurable helper properties.
- Empty legacy named-color map initialization.
- Incomplete inline formatter behavior.
- Dormant ESM declaration and relative-import failures.
- ANSI-aware Unicode slicing, wrapping, truncation, and visible-width handling.
- Theme-role resolution across every renderer.
- Lifecycle leaks, frame/final-status races, and unhandled background render failures in the managed terminal component path.
- Forced exits and per-instance SIGINT listeners in legacy animation controllers; cleanup now routes through one central signal coordinator.
- Divergent framework service-provider implementations; one canonical provider now owns bindings, helpers, commands, events, and teardown.
- Configuration range validation and health reporting for closed schedulers, writer pressure, data-source lifecycle, and plugin failures.

### Compatibility

- The v1 callable root and attached public surface are retained.
- Existing helpers remain available directly and through `Colors.legacy`.
- New managed APIs are additive; no existing property is intentionally removed.
