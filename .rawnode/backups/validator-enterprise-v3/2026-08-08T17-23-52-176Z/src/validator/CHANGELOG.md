# Changelog

## 2.0.0

### Compatibility

- Preserved `Validator`, `SchemaValidator`, and `EmailDomainValidator` root exports.
- Preserved legacy object, pipe, constructor, tuple, nested, plugin, sanitization, default, and error behavior.
- Added a generated v1 public API manifest and compatibility probe.
- Corrected stateful regular-expression execution without changing the public signature.
- Corrected legacy pipe parsing for comma arguments and Laravel-style string/array `min` and `max` semantics.

### Enterprise compiler and runtime

- Added application-scoped `ValidatorManager`, `RuleRegistry`, `SchemaCompiler`, and immutable compiled schemas.
- Added unified sync, async, cooperative, bulk, stream, and worker execution.
- Added fluent `Rule` and `Schema` APIs, schema composition, conditional branches, refinements, transformations, wildcards, nested scalar arrays, and JSON Schema/OpenAPI export.
- Added rich `ValidationResult`, `ValidationIssue`, `ErrorBag`, safe validated input, stable codes, RFC problem details, and JSON:API errors.
- Added `unique`/`exists` database adapters and RawMongo tenant/team/soft-delete support.
- Added file, MIME, extension, byte-size, cross-field, collection, conversion, normalization, ULID, and acronym-safe URL/UUID rules.

### Security and production operations

- Added depth, key, array, string, input-byte, error, rule-execution, deadline, and concurrency budgets.
- Added prototype-pollution and accessor-property guards.
- Added `AbortSignal` and deadline propagation.
- Added redacted metrics, health snapshots, Prometheus output, and slow-validation events.
- Added bounded worker pools, bounded email probe queues, circuit breaking, owned timers/sockets, and deterministic teardown.
- Made rule registration/replacement transactional, compile-cache policies isolated, and compiled field lookup state privately immutable.
- Added cyclic-graph rejection, cumulative nested-array budgets, deterministic hostile-input fuzzing, worker clone-failure recovery, and Prometheus-safe metric names/labels.
- Added explicit adapter ownership so application-scoped database/cache services are never closed accidentally.
- Hardened null-MX semantics, A/AAAA fallback, active network cancellation, greylist timer ownership, and bounded email shutdown.

### Framework and developer experience

- Added FormRequest, HTTP middleware, request helpers, WebSocket/TCP/UDP middleware, provider bindings, CLI doctor/rules/explain/check/generator/bench commands, CommonJS and ESM exports, and first-party TypeScript declarations.
- Added deterministic fakes, package contract tests, strict type tests, documentation, source checks, export checks, and benchmark tooling.
