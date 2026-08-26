# Migration from the original RawNode Test

## Why the internal rebuild was necessary

The original bundle exposed useful features but distributed execution across several partially overlapping runners and reporter/snapshot implementations. Version 1 keeps the public vocabulary while routing it into one supervised kernel.

## Minimal migration

No test rewrite is required for common CommonJS usage:

```js
const { describe, it, expect } = require('rawnode-test');
```

Move to ESM when convenient:

```js
import { describe, test, expect } from 'rawnode-test';
```

## Replace direct internal imports

Imports under historical `src/submodules/**` were implementation details and are not published as supported subpaths. Use:

- `rawnode-test`
- `rawnode-test/config`
- `rawnode-test/mocking`
- `rawnode-test/harness`
- `rawnode-test/reporters`
- `rawnode-test/coverage`
- `rawnode-test/testing`
- `rawnode-test/register`
- `rawnode-test/legacy`

## Hook behavior

Nested parent hooks are inherited. `afterEach` runs during test or setup failure. `afterAll` runs during suite cleanup when safely possible. Multiple failures are aggregated instead of overwriting the first error.

## Worker behavior

A worker crash, malformed message, non-zero exit, or exit without a result is now visible and fails the file. This may expose failures that the old runner accidentally reported as empty success.

## Reporters

`pretty` remains an alias for `spec`. Existing built-in names remain accepted. Custom reporters must use explicit relative/absolute module paths.

## Configuration functions

Parent lifecycle and plugin functions are supported. Worker-side fixture and RawNode application factories must live in modules or setup files.

## Process termination

Programmatic APIs return a `RunSummary`; they do not call `process.exit()`. The CLI maps the summary to an exit code.
