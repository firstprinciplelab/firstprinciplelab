# Changelog

## 2.0.0-enterprise.1 — 2026-07-17

### Added

- Instance-scoped `ReactiveRuntime`, configuration, registries and fluent builder.
- Universal lifecycle scopes and deterministic disposal.
- Bounded cooperative scheduler with lanes and backpressure.
- Transactional asset graph, head manager, dependency planning and reference ownership.
- Enterprise radix router and abortable navigation transactions.
- Fluent pages and components, props, emits, suspense, error boundaries, keep-alive and portals.
- SSR request runtime, state serializer, hydration manifest and event replay.
- Central URL, DOM, import, CSP and state security policies with trusted values.
- HTTP client, resources, cache, persistence, optimistic mutation and offline queue primitives.
- Versioned Live protocol, bounded queues, acknowledgements, sequencing and stale-patch rejection.
- Rendering/morph coordinator, safe expression interpreter, metrics, health, traces and diagnostics.
- First-party TypeScript declarations, release tooling, package-consumer validation and SHA-256 manifest.

### Fixed

- Standalone syntax failures in alternate Live LIS and SSR renderer files.
- Missing and incorrect relative import targets.
- SSR-unsafe DOM capability checks and browser global references.
- Queued disposed effects executing and re-subscribing.
- Directive DOM expando ownership, debounce cleanup and keyed-list identity handling.
- Inline Blade templates being treated as view names.
- `@error … @enderror` parsing and `$message` compilation.
- Server-side cache sweep timers retaining the Node.js event loop.
- Optional route URL trailing slash generation.
- Conditional-expression precedence in the safe interpreter.
- Strict serialized-state prototype-pollution handling.
- Trusted value construction and fluent trusted-value aliases.
- Live acknowledgement ID encoding and compatibility result shape.

### Compatibility

- The default profile remains `compat`.
- Existing root exports, legacy router, callable component factory, directive entrypoints and plugin boot surface remain available.
