# RawNode Helper Fabric Security Model

## Default-deny boundaries

- Global helper injection is disabled by all built-in profiles.
- Browser and worker exposure is limited to pure, context-free helpers with allowed side effects.
- Sensitive helpers cannot be exposed to View, browser, or workers.
- View denies environment access, raw service resolution, context internals, request/response objects, transport objects, cancellation internals, and redaction internals by default.
- Enterprise, production, and strict profiles protect reserved JavaScript and Node.js names.
- Canonical helper names cannot be shadowed through aliases.

## Data-path safety

Data-path and merge helpers block:

```text
__proto__ · prototype · constructor
```

By default, reads use own properties only. Writes and deletes never traverse inherited objects. Deep merge, cloning, redaction, and stable serialization do not invoke accessors. Operations enforce graph-wide path, depth, key, item, string, and byte budgets.

Repeated object references are handled without being misclassified as circular references, while true cycles remain bounded.

## Cancellation and retry

`timeout()` propagates an `AbortSignal` and settles at the deadline even when user code ignores cancellation. Already-aborted operations do not start.

`retry()` rejects uncertain delivery states unless the operation is explicitly idempotent or retry-safe. Backoff, jitter, attempts, deadlines, and parent cancellation are bounded. This prevents automatic retries after an operation may already have executed.

## Randomness

Server and browser `randomString()` implementations use cryptographic randomness and rejection sampling to avoid modulo-bias shortcuts. Unicode alphabets are processed by code point. Browser use requires `crypto.getRandomValues()`; insecure fallback is intentionally absent.

## Secrets and telemetry

Sensitive helper definitions suppress argument capture. Flight-recorder data is bounded by item count, total bytes, and argument bytes. Redaction is getter-safe and bounded. Metrics use bounded series cardinality.

## Manifests

The deterministic manifest hashes helper definitions, admitted aliases, profile, environment, and schema. Manifest operations enforce:

- lexical root confinement
- canonical parent/file realpath confinement against symlink escapes
- maximum read/write bytes
- schema, hash, counts, definitions, and aliases verification
- atomic writes with temporary-file cleanup

Production can compare a stored manifest with the current compiled runtime before serving traffic. Strict mode may require the manifest.

## Context isolation

The runtime consumes Foundation invocation storage and never stores a process-global `request`, `response`, `user`, `principal`, or `tenant`. Multi-application lookup fails on ambiguity, rejects cross-application invocation records, and never returns a closed runtime.

Trusted principal and tenant resolvers are authoritative, including an explicit `null` result that clears untrusted values. Resolvers must be synchronous so context construction remains deterministic.

## Exposure review checklist

A helper may enter the browser/worker manifest only when all are true:

1. its target explicitly includes the browser/worker;
2. it is not sensitive;
3. it is not a service helper;
4. it does not require invocation context;
5. every declared side effect is allowlisted;
6. profile and custom exposure policy allow it;
7. the implementation exists in the reviewed universal module.
