# RawNode Editor Handbook Validation

- Status: **FAIL**
- Checks: 17/18 passed
- Catalog: 45 examples
- Node/contract tests: 95/95 passed
- Test files: 88
- JavaScript files syntax-checked: 398
- API matrix rows: 72
- Duration: 9380 ms

## Checks

| Check | Status | Details |
|---|---|---|
| catalog-exactly-45-examples | PASS | `{"json":45,"markdown":45}` |
| catalog-numbers-1-through-45 | PASS | `{"first":1,"last":45}` |
| every-example-directory-has-readme | PASS | `{"directories":25}` |
| catalog-entrypoints-and-tests-exist | PASS | `{"checked":135}` |
| zero-npm-dependencies | PASS | `{"dependencyGroups":3,"violations":0}` |
| javascript-syntax | PASS | `{"checked":398}` |
| no-placeholder-code | PASS | `{"checked":209}` |
| relative-import-contracts | PASS | `{"checkedFiles":398}` |
| public-package-imports-resolve | PASS | `{"imports":8}` |
| native-websocket-only-in-explicit-compatibility-adapter | PASS | `{"violations":0}` |
| application-readmes-contain-complete-file-payloads | FAIL | article-editor README is missing complete payload markers. |
| enterprise-shared-source-has-complete-payloads | PASS | `{"files":31}` |
| handbook-has-exact-27-section-structure | PASS | `{"sections":27}` |
| api-matrix-includes-required-surface | PASS | `{"rows":72,"requiredSymbols":6}` |
| node-and-contract-tests | PASS | `{"testFiles":88,"tests":95,"pass":95,"fail":0,"cancelled":0,"skipped":0,"todo":0,"exitCode":0}` |
| article-editor-complete-file-set | PASS | `{"files":16}` |
| enterprise-studio-complete-file-set | PASS | `{"files":28}` |
| source-snapshot-and-provider-contract-present | PASS | `{"files":6}` |

## External validation not performed

- Real browser caret, selection, IME, clipboard, accessibility, responsive-layout, and mobile testing.
- Real RawMongo transaction, durability, index, backup, restore, replication, and failover testing.
- Real Redis cache, fanout, shared-rate-limit, stream, and multi-node presence testing.
- Live HTTP, WebSocket, RawSocketClient, network-partition, and backpressure testing.
- Multi-node convergence, rolling deployment, and worker failover testing.

## Validation boundary

The executable Node and source-contract suite validates the packaged code, imports, examples, server-side behavior, browser-module contracts under a minimal DOM shim, and application composition. It does not replace real browser, database, Redis, network, or multi-node deployment validation.
