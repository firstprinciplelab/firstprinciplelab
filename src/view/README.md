# RawNode View next-level upgrade

This upgrade kit keeps the existing RawNode View module intact and adds enterprise-grade capabilities around the current compiler, loader, markdown/docs system, adapters, hydration runtime, and component model.

## What changed

- Fluent API additions: `share`, chainable `helper`, chainable `directive`, `directives`, `composer`, `creator`, `namespace`, `theme`, `tenant`, `useManifest`, markdown extension registration, metrics helpers.
- Production artifacts: manifest model, precompiler, and commands for `view:precompile`, `view:clear`, `view:warm`, and `view:doctor`.
- Secure resolution: namespace/theme/tenant resolver with root-escape protection and safe absolute-path policy.
- Cache hardening: public cache manager, cache clearing/warming, dependency graph tracking, and dependency-aware invalidation in watch mode.
- Observability: profiler, render/client-module events, in-memory metrics snapshots, Prometheus-style output, and slow render detection.
- Diagnostics: `RawViewError` with view metadata, operation, compiler/target/hydration context, and source-frame support when available.
- Security policy: centralized URL sanitizer, trusted HTML wrapper, CSP nonce helpers, and markdown URL hardening.
- Streaming adapter: `iterate()` and `stream()` APIs that respect backpressure while preserving the current string-render contract.
- Markdown extension pipeline: `beforeParse`, `afterHtml`, and `afterCompile` hooks with built-in additions for admonitions, task lists, and code tabs.
- Islands runtime: `RawNodeIslands` browser runtime and an SSR helper for `data-rn-island` islands with `load`, `idle`, `visible`, `interaction`, and `never` hydration modes.
- Service provider: optional `ViewServiceProvider` that binds `view`, registers view commands, loads production manifests, and emits `view:ready`.

## Files included

```text
config/view.js
src/view/ViewServiceProvider.js
src/view/cache/ViewCacheManager.js
src/view/console/ViewCommands.js
src/view/errors/ViewError.js
src/view/fs/loader.js
src/view/index.js
src/view/manifest/ViewManifest.js
src/view/manifest/precompile.js
src/view/markdown/extensions.js
src/view/markdown/index.js
src/view/observability/ViewProfiler.js
src/view/resolution/ViewResolver.js
src/view/runtime/islands.js
src/view/security/ViewSecurityPolicy.js
```

## Safe rollout order

1. Copy the new files into the repo.
2. Replace the three modified existing files: `src/view/index.js`, `src/view/fs/loader.js`, and `src/view/markdown/index.js`.
3. Add `config/view.js`.
4. Register `ViewServiceProvider` in your provider list, or instantiate `RawView` manually with the same options as before.
5. Run existing view tests and render smoke tests.
6. Enable `VIEW_MANIFEST=true` only after `view:precompile` successfully creates a manifest.

## Backward compatibility notes

- Existing templates are not required to change.
- Existing `new RawView({ root })` still works.
- Existing `view.helper(name, fn)` and `view.directive(name, fn)` now return `this`; existing calls remain valid.
- Existing `view.helpers.foo` still works because `helpers` is now a callable function-object with helper properties.
- Existing lazy compilation remains the fallback even when a manifest is configured but missing.
- Existing Express and Fastify adapters continue to pass through `render()`.

## Validation performed in this kit

All included JavaScript files passed `node --check` syntax validation.
