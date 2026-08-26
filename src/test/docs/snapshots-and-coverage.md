# Snapshots and coverage

## Transactional snapshots

Workers never write snapshot files. A worker receives a prepared record set and returns a transaction. The parent:

1. loads each file once,
2. compares deterministic keys,
3. rolls back changes from failed retry attempts,
4. validates size and path policy,
5. writes a temporary file,
6. synchronizes and atomically renames it.

This prevents races between file workers.

```js
expect(value).toMatchSnapshot('stable-state');
```

Snapshot keys include the test file, full suite path, test name, explicit name, and assertion ordinal.

## Serializer

Stable serialization supports:

- cycles and repeated references
- BigInt and symbols
- Date, RegExp, Error, and causes
- Buffer, ArrayBuffer, DataView, and typed arrays
- Map and Set
- sparse arrays
- symbol-keyed properties
- deterministic object key order

## Updating and pruning

```bash
rnt snapshots
rnt snapshots --prune
```

A failed run does not blindly commit failed-attempt mutations.

## V8 coverage

```bash
rnt coverage
rnt coverage --threshold 85
```

Coverage sessions run in every file worker. The parent normalizes URLs, filters sources, merges functions and nested ranges, computes line maps, checks thresholds, and writes selected outputs.

```js
coverage: {
  enabled: true,
  include: ['src/**/*.{js,mjs,cjs}'],
  exclude: ['**/*.test.*'],
  reporters: ['text', 'json', 'lcov', 'html'],
  thresholds: {
    lines: 90,
    functions: 90,
    ranges: 85,
  },
}
```

## Coverage semantics

RawNode Test reports:

- executable line coverage
- function coverage
- V8 block/range coverage

It does not relabel V8 ranges as semantic branch coverage. A future source instrumenter is required before a trustworthy branch metric is exposed.
