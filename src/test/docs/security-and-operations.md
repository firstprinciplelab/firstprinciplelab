# Security and operations

A test runner executes project code with the developer’s privileges. RawNode Test therefore treats the worker boundary and generated artifacts as security-sensitive.

## Worker boundary

- configuration is normalized before transfer
- parent-only functions, plugins, reporters, and lifecycle callbacks are removed
- the remaining configuration must pass `structuredClone`
- protocol version, message order, terminal-result count, and message size are validated
- output capture is bounded
- memory resource limits are applied
- hard timeout terminates a hung worker
- an exit without a result is an infrastructure failure

## Secrets

Configure redacted keys:

```js
security: {
  redact: ['password', 'secret', 'token', 'authorization', 'cookie'],
  envAllowlist: ['PATH', 'HOME', 'NODE_ENV', 'TEST_DATABASE_URL'],
}
```

Reporters sanitize property values and common token/string formats. Do not intentionally attach secrets to test artifacts.

## File safety

- snapshot extensions cannot include path separators
- snapshot directories are resolved under the project root
- reporter artifact paths are contained by the configured output directory
- JSON caches and artifacts use atomic replacement
- source reports escape HTML and XML

## Resource leaks

```js
resources: {
  detectLeaks: 'warn', // off | warn | fail
  captureStacks: false,
  ignoredTypes: ['PROMISE', 'TickObject'],
}
```

Resource tracking identifies asynchronous handles created during a test and still active at completion.

## Cancellation

Each test receives `context.signal`. Timeouts abort that signal before the attempt is cleaned up. Run cancellation stops new scheduling, aborts active execution, and terminates workers when cooperative cleanup does not complete.

## Sync I/O and event-loop delay

Strict modes can record or block synchronous filesystem calls during test execution. Event-loop delay is measured when strict mode is active and can fail a passing test in `enforce` or `all` mode.

## Network policy

`strictNonBlocking.realNetwork` installs a worker-level network guard. Local protocol harnesses may use loopback. External traffic must be explicitly allowed or replaced with controlled fixtures.

## Signals

The CLI owns `SIGINT` and `SIGTERM` handlers only while running. Importing the library does not permanently install process handlers.

## CI recommendations

- pin Node major/minor for benchmark comparisons
- use a fixed seed per build
- split deterministic shards using the same config
- publish JSON/JUnit/coverage artifacts
- enable `failOnFlaky` once retry noise is understood
- use `detectLeaks: 'fail'` in hardened pipelines
- configure an environment allowlist
