# Compatibility Contract

## Default behavior

`Application` creates the upgraded `ServiceContainer` with profile `v1` unless `containerProfile` or `RAWNODE_CONTAINER_PROFILE` says otherwise.

This is deliberate. Replacing the files does not silently activate strict behavior.

## Preserved APIs

The locked contract verifies the complete original callable surface of:

- `Application`
- `Bootstrapper`
- `Config`
- `Container`
- `ServiceContainer`
- `ServiceProviderManager`
- Foundation named exports

This includes public methods and underscored methods that extensions may have called even though they were intended as internal.

Core preserved behavior includes:

- `bind`, `singleton`, `transient`, `requestScope`, `instance`, `constant`, and `alias`
- Existing return/chaining values
- Class, function, string, symbol, and object keys
- `static dependencies`
- Direct class auto-wiring
- Contextual bindings
- Tags
- Interceptors
- Decorators
- Property and method injection
- `AsyncLocalStorage` request isolation
- Current resolving/resolved/failed hooks
- Provider priority and registration ordering
- Register/init/boot/teardown lifecycle
- Reverse teardown
- Legacy `Container` constructor-name inference and `static inject`

## Additive exports

The foundation entry point retains:

```js
export * from './Application.js';
export * from './Container.js';
```

It additively exports the advanced container, provider manager, bootstrapper, configuration wrapper, errors, tokens, descriptors, fluent builder, diagnostics, commands, and provider base classes.

## V1 versus strict semantics

| Concern | `v1` | `strict` / `production` |
|---|---|---|
| Alias resolution | One hop | Canonical chain with cycle detection |
| Async graph | Final promise compatibility | Entire graph awaited |
| Finalized singleton | Existing repeated finalization behavior | Stable finalized identity |
| Missing request scope | Fallback map | Error |
| Promise in sync resolution | Allowed | `AsyncResolutionRequiredError` |
| Captive dependency validation | Off | On |
| Missing dependency validation | Off | On |
| Duplicate provider identity | Ignore-compatible | Error |
| Hook failure policy | Propagate | Propagate in strict; isolate in production |
| Compile freeze | Off | Available; production defaults to freeze |
| Metrics | Off | Production on |

## Legacy `Container`

`Container.js` is retained as an adapter over `ServiceContainer`. It preserves:

- `bindings`, `instances`, `aliases`, and `scopedInstances`
- `bind`, `singleton`, `scoped`, `instance`, `resolve`, `build`, `getDependencies`, `runScoped`, and `has`
- Parameter-name inference fallback
- `static dependencies`
- Legacy `static inject`

This removes duplicate long-term resolver ownership without breaking old callers.

## Migration sequence

1. Install while remaining on `v1`.
2. Run the entire RawNode/application suite.
3. Use `container:validate` and `app:doctor`.
4. Enable `strict` in development and CI.
5. Fix inactive scopes, captive dependencies, duplicate providers, alias cycles, and sync/async ambiguity.
6. Enable `production` in staging.
7. Compile/freeze after providers register.
8. Compare structural fingerprints across deployment replicas.
9. Promote to production.

## Intentional strict-mode errors

Strict profiles may reveal behavior that V1 tolerated:

- Resolving a request service outside a request
- A singleton directly capturing a request-scoped service
- Circular alias chains
- Missing hard provider dependencies
- A synchronous call reaching an async-only binding
- Duplicate stable provider IDs
- Mutation after freeze

These are opt-in correctness checks, not default breaking changes.
