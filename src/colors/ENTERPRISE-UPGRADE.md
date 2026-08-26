# RawNode Colors Enterprise Upgrade

This document records the compatibility-preserving transformation applied to
the uploaded RawNode Colors source dump.

## Upgrade boundary

The source dump remains the compatibility baseline. The modern runtime is
additive and the legacy object is attached only after the authoritative root
has defined its own properties. Existing property names, callable behavior,
and captured return types are protected by a generated v1 manifest and
behavioral probes.

## Architecture delivered

```text
Callable v1-compatible export
          │
          ▼
   instance ColorsRuntime
  ┌────────┼─────────┬──────────────┐
  ▼        ▼         ▼              ▼
style   security   themes        plugins/hooks
DAG     policy     registry       lifecycle
  │        │         │              │
  └────────┴─────────┴──────┬───────┘
                            ▼
                      StyledText IR
                 ┌──────────┼──────────┐
                 ▼          ▼          ▼
               ANSI       plain       HTML/tokens
                 │
                 ▼
            TerminalSession
      writer / scheduler / cursor / signals
                 │
                 ▼
      progress / spinner / table / dashboard
```

## Production controls

- Immutable, prototype-safe configuration.
- Scoped color capability detection per stream.
- Safe, strict, and compatibility security modes.
- Explicit `TrustedAnsi` values rather than implicit trust.
- URL scheme allowlisting and terminal control inspection.
- Bounded terminal queues with coalescing and overflow policies.
- Central process-signal registration and idempotent cleanup.
- Abort-aware components and data sources.
- Plugin registration, ordering, duplicate policy, and disposal.
- Metrics for styles, degradation, security, hooks, plugins, terminal I/O,
  backpressure, and components.
- Health, snapshots, Prometheus output, and doctor diagnostics.

## Performance controls

- Interned style-chain nodes avoid rebuilding identical chains.
- Compiled styles avoid proxy traversal in hot loops.
- Bounded caches for dynamic styles and compiled pipelines.
- Allocation-light ANSI generation and color degradation.
- Grapheme segmentation reuse and ANSI-aware visible layout.
- Coalesced terminal frames under pressure.
- Budgeted rendering and deterministic component cleanup.

## Compatibility controls

- Generated manifest of every captured v1 own property and symbol.
- Descriptor and value-type comparison.
- Behavioral probes at forced color levels.
- Legacy `stats()` return shape retained exactly.
- Legacy methods attached without replacing modern root properties.
- Tightened security remains opt-in through `safe` or `strict`.

## Validation at release-candidate build

- 273 JavaScript files pass syntax validation.
- Zero unresolved relative imports.
- All 13 executable package entry points import successfully.
- All 68 automated tests pass.
- All 110 captured v1 public entries remain present and type-compatible.
- The default export remains callable.
- Runtime npm dependencies remain zero.
- First-party declaration files pass strict NodeNext type checking.
- No compatibility module calls `process.exit()` or installs its own literal process-signal listener; legacy controllers share the centralized signal coordinator.

Run the complete local validation with:

```bash
npm run check
npm test
npm run doctor
npm run benchmark
npm pack --dry-run
```
