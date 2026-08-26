# RawNode Live Complete Handbook and Cookbook — v4.0.1

This is the source-verified RawNode Live handbook, cookbook, progressive examples suite, integration guide, production operations manual, benchmark harness, and two complete applications.

The package is intentionally self-contained: it copies the canonical RawNode Live v4.0.1 server/browser graphs and the exact supporting RawSocketClient and Reactive surfaces needed to validate the documented examples without installing an npm dependency.

## Start here

1. Read [`docs/HANDBOOK.md`](docs/HANDBOOK.md).
2. Run the [`60-second Counter`](examples/live/02-counter/README.md).
3. Follow the numeric ladder in [`examples/live/README.md`](examples/live/README.md).
4. Study the [`Live Workshop`](applications/live-workshop/README.md).
5. Study the [`Enterprise Workspace`](applications/enterprise-workspace/README.md).
6. Use [`docs/PRODUCTION-OPERATIONS.md`](docs/PRODUCTION-OPERATIONS.md) before deployment.

## Canonical architecture documented by this package

```text
RawNode View
    initial SSR, RNV layouts, import maps, page structure

RawNode Live server
    signed authoritative state, explicit actions, scheduling, idempotency,
    persistence, rooms, broadcasts, resume, pages, metrics

RawNode Live browser v4
    component graph, ownership, patch pipeline, local state, commands,
    batching, streams, optimistic/offline/tabs/forms/uploads/diagnostics

RawSocketClient
    one physical WebSocket, reconnect, acknowledgements, heartbeat,
    backpressure, bounded transport queue

RawNode Reactive
    optional local signals, effects, directives, DOM helpers and companions

SDSPA
    independently owns document-level navigation, history, head and assets
```

The browser release is v4; the negotiated Live wire protocol remains v3 with compatibility for supported earlier versions.

## Verify the package

```bash
node tools/verify.mjs
node tools/verify-manifest.mjs
```

To reproduce and record every validation artifact, including the 24-scenario benchmark suite:

```bash
node tools/record-validation.mjs
node tools/build-manifest.mjs
node tools/verify-manifest.mjs
```

Individual commands:

```bash
node tools/check-types.mjs
node tools/run-tests.mjs
node --expose-gc benchmarks/run.mjs
```

## Executed validation snapshot

The packaged evidence records:

- 664 JavaScript files passing syntax checks;
- 276 relative imports resolving across the active cookbook/application graph;
- 15 recommended package/import-map aliases importing successfully;
- a passing TypeScript NodeNext consumer;
- 51 server exports, 27 browser exports, and 8 browser-protocol exports inventoried;
- 26 provider bindings, 4 application helpers, and 43 browser globals mapped;
- 134 source-derived error codes, 48 lifecycle events, and 17 Live commands documented;
- 122 import-map entries parsed and 45 published browser modules resolved;
- 29 handbook sections and 34 complete example/application READMEs;
- 40 executable tests passed, with 0 failed and 0 skipped;
- 24 local benchmark scenarios recorded;
- 0 external npm dependencies.

See [`docs/VALIDATION-EVIDENCE.md`](docs/VALIDATION-EVIDENCE.md) and the machine-readable [`validation/summary.json`](validation/summary.json).

## Accuracy model

Every example distinguishes:

- **Source-verified** — the API and behavior appear in the copied latest implementation.
- **Test-verified** — executable Node assertions validate the stated contract.
- **Browser integration** — the real browser module path and lifecycle are shown.
- **Real-browser validation required** — fake-DOM or source checks are not represented as native-browser proof.
- **External infrastructure required** — Redis, RawMongo, Auth/Session/Access, FS, proxy, TLS, or multi-node behavior must be validated in the deployment environment.

The package does not turn Node tests, fake Redis, fake cluster fanout, or fake DOM execution into production certification. Current external release gates are listed in [`docs/BROWSER-VALIDATION.md`](docs/BROWSER-VALIDATION.md), [`docs/BENCHMARKING.md`](docs/BENCHMARKING.md), and [`docs/PRODUCTION-OPERATIONS.md`](docs/PRODUCTION-OPERATIONS.md).

## Package map

```text
rawnode-live-complete-cookbook-v4.0.1/
├── applications/       # complete Workshop and Enterprise Workspace
├── benchmarks/         # 24-scenario local benchmark harness
├── docs/               # handbook, API, directives, commands, errors, ops
├── env/                # development, test and production profiles
├── examples/live/      # 56-example progressive ladder
├── reference/          # latest source/config/layout entrypoint snapshots
├── tests/              # package consumers, fake app/router/DOM/storage
├── tools/              # checks, inventories, evidence, manifest utilities
├── validation/         # executed machine-readable evidence
├── vendor/             # copied canonical server/browser/type graphs
├── MANIFEST.json       # generated SHA-256 and mode manifest
└── package.json
```

## Zero dependencies

The package declares no `dependencies` or `devDependencies`. Its tools use Node core plus the copied RawNode source graphs.
