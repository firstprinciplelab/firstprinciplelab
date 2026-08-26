# Architecture

## Execution flow

```text
legacy/object/pipe/tuple/fluent schema
                  │
                  ▼
             RuleParser
                  │
                  ▼
          immutable SchemaCompiler
       ┌──────────┼───────────┐
       │          │           │
 presence   normalization   constraints
       │          │           │
       ├──── type/coercion ────┤
       │          │           │
 relational    nested      async adapters
       └──────────┼───────────┘
                  ▼
          transformations/output
                  │
                  ▼
 ValidationResult + ErrorBag + metrics
```

## Compatibility façade

`src/submodules/app/index.js` selects the legacy implementation by default and delegates strict/enterprise schemas to `ValidatorManager`. The original implementation is preserved in `legacy.js`, so compatibility does not depend on reimplementing every historical edge case in the compiler.

## Registry

Every enterprise rule has explicit metadata: canonical name, aliases, phase, kind, async status, worker safety, error code, HTTP status, severity, message, owner, and version. Registries are application-scoped, cloneable, inspectable, and freezeable after production boot.

## Compiler

The compiler normalizes all schema forms, resolves aliases, validates unknown rules, classifies async/worker-safe plans, compiles nested schemas, orders phases, computes a stable schema hash, and returns an immutable `CompiledSchema`. `ValidatorManager` maintains an LRU-style compile cache keyed by schema, profile, options, and registry generation.

## Runtime

One plan drives synchronous, asynchronous, cooperative, bulk, stream, and worker execution. This prevents semantic drift and duplicate plugin invocation. Sync validation rejects async schemas in strict/enterprise mode.

## Context and adapters

`ValidationContext` carries request ID, user, tenant, team, guard, transport, locale, services, adapters, metadata, AbortSignal, and deadline. Rules access infrastructure through context adapters rather than global state.

## Result model

`ValidationResult` is both compatibility-friendly and machine-friendly. `ErrorBag` stores structural path arrays internally and renders dot paths, problem details, legacy errors, or JSON:API errors on demand.

## Lifecycle

Managers, worker pools, email validators, timers, queues, sockets, and adapters have explicit `close()`/`teardown()` paths. Imports do not intentionally keep the process alive.
