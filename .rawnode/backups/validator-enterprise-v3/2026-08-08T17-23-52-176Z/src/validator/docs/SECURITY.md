# Security and Production Limits

Enterprise validation treats incoming data as adversarial.

## Structural limits

Configure limits through `ValidatorManager`:

```js
const manager = new ValidatorManager({
  profile: 'enterprise',
  limits: {
    maxDepth: 24,
    maxKeys: 10_000,
    maxArrayItems: 100_000,
    maxStringBytes: 2 * 1024 * 1024,
    maxInputBytes: 16 * 1024 * 1024,
    maxErrors: 250,
    maxRuleExecutions: 1_000_000,
    maxAsyncConcurrency: 16,
    maxQueuedAsyncRules: 10_000,
    deadlineMs: 10_000,
  },
});
```

## Object graph protection

Enterprise mode rejects `__proto__`, `prototype`, and `constructor` keys before cloning. It also rejects accessor properties so getters cannot execute unexpectedly during validation. Strict and enterprise profiles reject cyclic object graphs; legacy mode retains cycle-tolerant behavior for compatibility.

`maxArrayItems` is a cumulative object-graph budget as well as a per-array cap. A payload cannot bypass it by distributing many small arrays throughout a deeply nested structure.

## Cancellation

Pass `signal` or `deadlineMs` through `ValidationContext`. Async rules, workers, DNS, SMTP, TLS, and cooperative execution check cancellation and deadlines.

## Unknown input

Use `strip` for public DTOs that tolerate extra fields or `error` for strict contracts. `preserve` remains available for compatibility.

## Sensitive values

Mark fields with `.sensitive()` and avoid putting raw input values in rule metadata. Built-in metrics and lifecycle events report schema IDs, rules, paths, codes, counts, and durations rather than secrets.

## Regex safety

Global/sticky expressions reset `lastIndex` before and after each test. Compiled schemas retain RegExp operability rather than freezing their mutable execution state.

## Output encoding

Strict/enterprise mode does not HTML-escape values by default. Validation, normalization, and storage sanitization are distinct from output-context encoding. RawNode View should encode at render time.

## Network validation

Email network checks are bounded by queue size, concurrency, per-operation timeouts, overall deadlines, host allow policies, response-size limits, and circuit breakers. TLS verification is enabled by default in enterprise mode.

## Explicit security policy

Profiles supply safe defaults, and each policy can be configured independently:

```js
const manager = new ValidatorManager({
  profile: 'enterprise',
  security: {
    blockedKeyPolicy: 'error',
    getterPolicy: 'reject',
    cyclePolicy: 'error',
    unicode: 'warn',
  },
});
```

Configuration rejects unsupported policy names during boot rather than silently weakening the selected profile.
