# Upgrade from RawNode Test 0.x

## No-change path

Existing CommonJS tests can continue to import the package root:

```js
const { describe, it, expect, beforeEach } = require('rawnode-test');
```

Existing preload use also remains valid:

```bash
node --require rawnode-test/register test/example.test.cjs
```

## Recommended ESM path

```js
import { describe, test, expect } from 'rawnode-test';
```

## Configuration aliases

The following old keys are normalized:

| Old key | v1 key |
|---|---|
| `testDir` | `roots: [testDir]` |
| `timeout` | `timeouts.test` |
| numeric `retries` | `retries.tests` |
| `reporter` | `reporters` |
| `coverageThreshold` | `coverage.thresholds.lines` |
| boolean `strictNonBlocking` | `strictNonBlocking.mode` |
| `failOnRealNetwork` | `strictNonBlocking.realNetwork` |

## Behavior that is stricter by design

- Worker crashes and exits without a terminal result fail the run.
- Reporter failures fail the run but do not erase test results.
- Async suite declarations are rejected; move async work into hooks or fixtures.
- Executable fixture/application functions cannot be embedded in worker configuration. Use setup files or module descriptors.
- Non-empty `projects` and unsupported isolation modes are rejected.
- Snapshot paths and extensions cannot escape the configured project root.
- Concurrent tests cannot mutate process-global timers, modules, environment variables, working directory, or network policy.

## Snapshot migration

The v1 snapshot manager reads supported legacy JSON records and writes atomically through a parent-owned transaction. Run:

```bash
rnt snapshots
rnt snapshots --prune
```

Review the diff before committing changed records.

## Reproduction data

Every run carries a seed. Re-run a failure with:

```bash
rnt run --seed <reported-seed> --grep "full test name"
```
