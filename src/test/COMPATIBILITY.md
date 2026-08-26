# Compatibility contract

RawNode Test v1 keeps the established public package contract while replacing fragmented internals with one kernel.

## Preserved public API

- `describe`, `suite`, `test`, `it`
- `beforeAll`, `afterAll`, `beforeEach`, `afterEach`
- `expect`, `assert`
- `mock`, `createMock`, `mockModule`, `stubTimers`
- `toMatchSnapshot`
- `run`, `runRegistered`
- `benchmark`, `generateDetailedCoverageReport`, `generateLCOVReport`
- callable `colors` compatibility facade

## Preserved loading modes

- ESM package root
- CommonJS package root
- `rawnode-test/register` preload
- `rawnode-test/legacy`
- `.js`, `.mjs`, and `.cjs` test files

## Preserved command names

`rnt` and `rawnode-test` resolve to the same CLI.

## Compatibility policy

1. Public contract tests are release gates.
2. Existing aliases delegate to the v1 implementation.
3. Deprecated behavior receives a documented replacement before removal.
4. Internal historical files under `src/submodules` are retained in the source archive for forensic reference but are not published as supported package subpaths.
5. Security and correctness fixes may make previously silent failures explicit.

## Node support

Node.js 20 and later is the supported runtime baseline.
