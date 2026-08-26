# Architecture

```text
Legacy strings / object rules / fluent rules / FormRequest / Studio definitions
                                  │
                                  ▼
                      Compatibility normalization
                                  │
              ┌───────────────────┴───────────────────┐
              ▼                                       ▼
      Enterprise v2 compiler                  Universal compiler
      (unchanged production path)             (portable target plans)
              │                                       │
              ▼                      ┌────────────────┼───────────────┐
      Enterprise engine              ▼                ▼               ▼
                             Node plan       Browser plan      Worker plan
                                      \        |        /
                                       Canonical result
                                             │
                   Legacy adapter / Problem Details / form state / protocol
```

The v2 engine remains the compatibility authority. The universal engine is independently compiled and can be used directly, through shadow execution, or through browser/server reconciliation.

## Core boundaries

- `src/enterprise`: preserved v2 enterprise engine and compatible hardening.
- `src/universal`: environment-neutral contracts, compiler, scheduler, input guard, execution engine, results, and fluent API.
- `src/runtime/node`: lazy Node loader for the universal ESM runtime.
- `src/runtime/browser`: DOM forms, native constraints, workers, remote validation, and cross-tab coordination.
- `src/manifest`: browser disclosure boundary and deployable build contract.
- `src/compatibility`: surface, behavior, differential, and shadow checks.
- `src/studio`: schema/rule/story registry, analysis, generation, tracing, and optional server.
- `src/integrations`: transport-neutral remote protocol and RawNode bindings.

## Lifecycle

Construction and provider registration are side-effect free. Browser observation starts only through `runtime.start()` or the explicit boot entry. Studio listeners start only through `startServer()`. Worker pools, adapters, and external services close through explicit lifecycle teardown.
