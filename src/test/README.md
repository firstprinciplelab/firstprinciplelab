# RawNode Test

RawNode Test is a zero-dependency, worker-isolated test platform for RawNode and modern Node.js. It combines a fluent ESM-first API with deterministic execution, strict lifecycle cleanup, snapshots, V8 coverage, enterprise reporters, first-party protocol harnesses, and compatibility adapters for the original RawNode Test surface.

## What changed in v1

The old package contained several independent runners, report formats, snapshot paths, and worker strategies. Version 1 establishes one execution path:

```text
CLI / ESM API / CJS compatibility bridge
                 │
                 ▼
      immutable validated configuration
                 │
       discovery + dependency graph
                 │
       deterministic run planner
                 │
     scheduler + worker supervisor
                 │
      file-isolated worker runtime
                 │
 DSL → fixtures → hooks → test → cleanup
                 │
 versioned events → reporters / snapshots / coverage
```

Existing public names such as `test`, `describe`, `run`, `beforeEach`, `assert`, `mock`, `mockModule`, `stubTimers`, `toMatchSnapshot`, `benchmark`, and coverage helpers remain available. New code should use the ESM API.

## Requirements

- Node.js 20 or newer
- No runtime, optional, or peer dependencies
- ESM and CommonJS test files are supported

## Install and initialize

```bash
npm install --save-dev rawnode-test
npx rnt init
```

Run tests:

```bash
npx rnt run
npx rnt watch
npx rnt coverage
```

## First test

```js
import { describe, test, expect, beforeEach } from 'rawnode-test';

let value;

beforeEach(() => {
  value = 40;
});

describe('math', () => {
  test('adds', () => {
    expect(value + 2).toBe(42);
  });

  test.each([
    [1, 2, 3],
    [2, 3, 5],
  ])('adds %d and %d', (left, right, expected) => {
    expect(left + right).toBe(expected);
  });
});
```

## Fluent tests

```js
import { test } from 'rawnode-test';

test
  .case('rebuilds a projection', async ({ use, signal }) => {
    const database = await use('db');
    await database.rebuild({ signal });
  })
  .tag('database', 'projection')
  .using('db')
  .timeout('10s')
  .retry(2, { delay: '100ms', backoff: 2 })
  .register();
```

Supported modifiers include `only`, `skip`, `todo`, `each`, `concurrent`, `sequential`, `fails`, `skipIf`, and `runIf`.

## Configuration

```js
// rawnode.test.mjs
import { defineConfig } from 'rawnode-test';

export default defineConfig({
  roots: ['tests'],
  include: ['**/*.test.{js,mjs,cjs}', '**/*.spec.{js,mjs,cjs}'],
  concurrency: 'auto',
  testConcurrency: 1,
  isolation: 'file',
  timeouts: {
    test: '5s',
    hook: '5s',
    fixture: '10s',
    file: 0,
  },
  retries: {
    tests: 0,
    files: 1,
    delayMs: 0,
    backoff: 1,
  },
  reporters: ['spec'],
  coverage: {
    enabled: false,
    reporters: ['text', 'json', 'lcov'],
    thresholds: { lines: 0, functions: 0, ranges: 0 },
  },
  snapshots: { update: false, prune: false },
  resources: { detectLeaks: 'warn' },
  strictNonBlocking: { mode: 'off', realNetwork: false },
});
```

Configuration is normalized, safety-bounded, deeply frozen, and validated before discovery begins. Unsupported execution modes fail explicitly rather than being silently ignored.

## Fixtures

Inline fixtures are ideal for tests and setup files:

```js
import { fixture, test, expect } from 'rawnode-test';

fixture('account', async () => {
  const account = { id: 7 };
  return {
    value: account,
    async dispose() {
      // deterministic cleanup
    },
  };
}, { scope: 'test' });

test('uses an account', async ({ use }) => {
  expect((await use('account')).id).toBe(7);
}, { fixtures: ['account'] });
```

Worker configuration can register module-backed fixtures:

```js
export default defineConfig({
  fixtures: {
    database: {
      module: './test/fixtures/database.mjs',
      export: 'databaseFixture',
      scope: 'file',
    },
  },
});
```

## RawNode application testing

```js
export default defineConfig({
  rawnode: {
    enabled: true,
    scope: 'file',
    application: {
      module: './test/create-application.mjs',
      export: 'createApplication',
    },
  },
});
```

This provides `rawnode`, `app`, `container`, `db`, `redis`, `cache`, `auth`, `session`, `mailer`, `events`, `view`, `logger`, `http`, `tcp`, `udp`, and `websocket` fixtures when their bindings are available.

## Optional RawNode Colors integration

The test package remains standalone and dependency-free. Human-facing reporters can optionally use a first-party RawNode Colors module:

```js
export default defineConfig({
  colors: {
    enabled: 'auto',
    module: './src/colors/index.js',
    profile: 'safe',
  },
});
```

When that module is unavailable, a small internal ANSI-safe formatter is used. Machine reporters never depend on terminal styling.

## CommonJS compatibility

```js
const { describe, test, expect } = require('rawnode-test');
```

Plain Node preload mode is retained:

```bash
node --require rawnode-test/register tests/example.test.cjs
```

The compatibility bridge delegates execution to the same v1 kernel; it is not a second test runner.

## Exit codes

- `0`: successful run
- `1`: test, snapshot, coverage, reporter, or worker failure
- `2`: recovered flaky test when `failOnFlaky` is enabled
- `3`: configuration or doctor failure
- `130`: interrupted run

## Production support boundary

Version 1 production support is deliberately narrow where correctness matters:

- Supported isolation: fresh worker per test file
- Supported project model: one normalized project per run
- Coverage: V8 line, function, and range coverage
- Snapshots: parent-owned transactional JSON snapshots

Batch worker reuse, child-process isolation, multi-project coordination, semantic branch instrumentation, distributed workers, browser execution, mutation testing, and property-based fuzzing remain explicit roadmap items. Configuration does not pretend these modes already work.

## Documentation

- [Architecture](docs/architecture.md)
- [Configuration](docs/configuration.md)
- [CLI](docs/cli.md)
- [Assertions](docs/assertions.md)
- [Mocking and virtual time](docs/mocking.md)
- [Fixtures](docs/fixtures.md)
- [Snapshots and coverage](docs/snapshots-and-coverage.md)
- [Reporters and plugins](docs/reporters-and-plugins.md)
- [RawNode testing](docs/rawnode-testing.md)
- [Security and operations](docs/security-and-operations.md)
- [Migration guide](docs/migration-v0-to-v1.md)
- [Benchmarking and validation](docs/benchmarking-and-validation.md)
- [Roadmap](docs/roadmap.md)
