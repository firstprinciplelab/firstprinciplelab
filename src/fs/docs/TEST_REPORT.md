# RawNode FS Verification Report

Generated: 2026-07-31

## Commands

```bash
npm run check
npm test
npm run check:types
npm run manifest
node --expose-gc benchmarks/run.mjs --memory=200 --local=40 --samples=3 --bytes=1024
```

## Results

- Archive portability: **pass** — no case-fold or Unicode-normalization path collisions.
- Source/import graph: **pass** — 61 JavaScript files checked.
- Package exports: **pass** — 14 JavaScript export targets and 15 package entries loaded.
- Zero-dependency contract: **pass**.
- Compatibility contract: **pass** — 38 exports, 33 RNFS methods, and 55 aliases.
- Behavioral suite: **pass** — 43 tests, 0 failures, 0 skipped.
- Strict NodeNext consumer types: **pass**.
- Distribution manifest: **pass** — 75 files; final byte count recorded in `MANIFEST.json`.
- Reproducible benchmark: **pass** — raw JSON retained in `benchmark-results.json`; no superiority claim made.

## Covered fault and security boundaries

- case-fold and Unicode-normalization package-path collisions;
- both HTTP driver package subpath spellings resolving one implementation;

- object commit followed by metadata/finalization failure;
- read stream early close and cancellation;
- admission queue/concurrency/byte rejection;
- operation deadline settlement;
- ambiguous streamed HTTP mutation retry denial;
- replayable idempotent mutation retry;
- encoded/double-encoded traversal;
- local symlink escape and create-only precondition;
- SSRF/private-address rejection and DNS pinning;
- XML declarations, depth, item, and byte limits;
- metadata revision conflicts, projections, cursor bounds, and RawMongo indexes;
- audit redaction/hash chain/size bounds;
- metric cardinality bounds;
- tenant-prefix collision resistance;
- CLI machine output, dry-run, stream completion, and active-handle cleanup.

## Qualification

Default verification is fully local and first-party. It does not claim live-account conformance for every cloud provider, restart-safe multipart sessions, a durable event outbox, distributed quota enforcement, or encryption key rotation; those remain later phases in the audit.
