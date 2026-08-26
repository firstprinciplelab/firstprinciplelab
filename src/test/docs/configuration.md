# Configuration

RawNode Test searches these files in order:

1. `rawnode.test.mjs`
2. `rawnode.test.js`
3. `rawnode.test.cjs`
4. `rawnode.test.json`
5. `rawnode-test.config.mjs`
6. `rawnode-test.config.js`
7. `rawnode-test.config.cjs`
8. `rawtest.config.js`
9. `rawtest.config.cjs`

Use `defineConfig()` for editor inference.

```js
import { defineConfig } from 'rawnode-test';

export default defineConfig({
  name: 'application',
  roots: ['tests'],
  include: ['**/*.test.{js,mjs,cjs}'],
  exclude: ['**/node_modules/**', '**/fixtures/generated/**'],
  setupFiles: ['./tests/setup.mjs'],
  concurrency: 'auto',
  testConcurrency: 1,
  seed: 'auto',
  shuffle: true,
  shard: null,
});
```

## Timeouts and retries

```js
export default defineConfig({
  timeouts: {
    test: '5s',
    hook: '5s',
    fixture: '10s',
    file: 0,
    shutdown: '5s',
  },
  retries: {
    tests: 1,
    files: 1,
    delayMs: '50ms',
    backoff: 2,
    maxDelayMs: '5s',
  },
});
```

Duration values accept numbers in milliseconds or strings ending in `ms`, `s`, `m`, or `h`.

Test retries rerun the failing test attempt. File retries are reserved for infrastructure failures.

## Selection

```js
export default defineConfig({
  filters: {
    grep: 'billing',
    invert: false,
    tags: ['integration'],
    excludeTags: ['slow'],
    files: [],
    related: [],
    failed: false,
  },
});
```

CLI values override file configuration.

## Workers

```js
export default defineConfig({
  isolation: 'file',
  worker: {
    hardTimeoutMs: 0,
    cleanupGraceMs: 250,
    maxOldGenerationSizeMb: 512,
    maxYoungGenerationSizeMb: 64,
    stackSizeMb: 8,
    maxOutputBytes: 2 * 1024 * 1024,
    maxMessageBytes: 8 * 1024 * 1024,
    infrastructureRetries: 1,
  },
});
```

A hard timeout is the final protection against a file that ignores cooperative cancellation.

## Reporters

```js
export default defineConfig({
  reporters: [
    'spec',
    { name: 'json', options: { file: 'results.json' } },
    { name: 'junit', options: { file: 'junit.xml' } },
  ],
  outputDir: 'reports/rawnode-test',
});
```

Custom reporter paths must be explicit relative or absolute paths.

## Security bounds

```js
export default defineConfig({
  security: {
    maxConfigDepth: 32,
    maxConfigKeys: 10_000,
    maxTestNameBytes: 16 * 1024,
    maxAttachmentBytes: 8 * 1024 * 1024,
    maxSnapshotBytes: 16 * 1024 * 1024,
    redact: ['password', 'secret', 'token', 'authorization', 'cookie'],
    envAllowlist: null,
  },
});
```

`envAllowlist` restricts variables copied to workers. Essential runtime variables are retained.

## Strict non-blocking modes

| Mode | Behavior |
|---|---|
| `off` | no sync-I/O audit |
| `audit` | record violations |
| `warn` | record warning diagnostics |
| `enforce` | block user sync filesystem calls during tests |
| `framework-only` | block framework-origin sync filesystem calls |
| `all` | block both origins |

`strictNonBlocking.realNetwork` denies real network connections except allowed loopback access used by local harnesses.

## Unsupported configuration

Version 1 rejects:

- isolation modes other than `file`
- non-empty `projects`
- in-memory function values in `fixtures`
- in-memory function values in `rawnode.application`

Executable fixture and application setup must be registered in a setup file or referenced through a module descriptor so it can be loaded inside the worker.
