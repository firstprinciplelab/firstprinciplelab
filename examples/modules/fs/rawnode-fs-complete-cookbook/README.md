# RawNode FS Complete Cookbook

The definitive source-verified usage guide, runnable examples suite, integration handbook, production operations guide, two complete applications, tests, benchmarks, and validation package for RawNode FS (RNFS) `3.0.1`.

## What is included

```text
rawnode-fs-complete-cookbook/
├── examples/fs/                 61 progressive examples + 2 app wrappers
├── applications/                public media library + enterprise vault
├── vendor/rawnode-fs/           audited RNFS v3.0.1 source
├── vendor/rawnode-faker/        optional deterministic fixture integration
├── tests/                       cookbook contract tests
├── fixtures/                    current source-audit and failure fixtures
├── env/                         safe environment templates
├── docs/                        handbook, API index, environment, validation
├── benchmarks/                  reproducible zero-dependency benchmark harness
├── tools/                       checks, tests, manifest, validation
├── MANIFEST.json                generated SHA-256 manifest
└── package.json                 zero runtime dependencies
```

## Install or unpack

```bash
unzip rawnode-fs-complete-cookbook-v1.0.0.zip
cd rawnode-fs-complete-cookbook
npm run verify
```

No dependency installation step is required. `npm run verify` checks every manifest SHA-256 and portable path before you run the examples.

## Requirements

- Node.js `>=20.19.0`
- No `npm install` is required.
- No external npm package is used.
- Real cloud workflows require separately supplied provider credentials and infrastructure.

## First run

```bash
node examples/fs/01-local-quick-start/example-02-local-quick-start.mjs
```

Expected shape:

```json
{
  "ok": true,
  "sha256": "<64 hexadecimal characters>",
  "listed": 1
}
```

The example creates a temporary directory, streams through RNFS, asserts the result, closes RNFS, and removes the directory.

## Run all examples

```bash
npm run examples
```

## Run all tests

```bash
npm test
```

This executes:

- cookbook contract tests;
- all 61 examples;
- both complete application suites;
- the 43-test upstream RNFS suite.

## Run validation

```bash
npm run validate
```

Validation covers syntax, imports, public exports, package aliases, zero dependencies, portable paths, documentation structure, API-to-example coverage, environment secret safety, examples, applications, upstream RNFS tests, benchmarks, and the manifest.

## Run benchmarks

```bash
npm run bench
```

To shorten or expand a run:

```bash
RNFS_BENCH_SCALE=0.25 npm run bench
RNFS_BENCH_SCALE=2 RNFS_BENCH_CONCURRENCY=4 npm run bench
```

Results are written to `benchmarks/results/latest.json` with Node/OS/CPU context, durability settings, p50/p95/p99, throughput, RSS change, and event-loop delay.

## Documentation

- [Complete 30-section handbook](docs/HANDBOOK.md)
- [API-to-example index](docs/API_TO_EXAMPLE_INDEX.md)
- [Environment and Dotenv handbook](docs/ENVIRONMENT.md)
- [Exact File / Anchor / Action / Payload presentation](docs/FILE-PRESENTATION.md)
- [Validation report](docs/VALIDATION.md)

## Complete applications

### Public Media Library

```bash
node --test applications/public-media-library/tests/*.test.js
node examples/fs/public-media-library/run.mjs
```

Covers streamed public media, MIME/size validation, metadata, storage links, deterministic product fixtures, URLs, listing, pagination, deletion, policy context, audit, metrics, and shutdown.

### Enterprise Storage Vault

```bash
node --test applications/enterprise-storage-vault/tests/*.test.js
node examples/fs/enterprise-storage-vault/run.mjs
```

Covers hashed tenant isolation, encrypted objects, key resolution, RawMongo metadata, conditional writes, multipart, private reads, cross-driver archive, integrity, default-deny policy, events, audit, metrics, diagnostics, reconciliation semantics, and shutdown.

## Accuracy labels

- **Source-verified:** the public method/export exists in the latest source.
- **Test-verified:** an identified automated test covers the behavior.
- **Executed in this response:** the example was run successfully during package construction.
- **External-provider validation required:** live cloud credentials/infrastructure are still required.
- **Application extension:** implemented from public APIs and not mislabeled as RNFS Core.

## Known current source limitations

The handbook reports rather than hides these issues:

1. The current `rawnode-fs/testing` `collectStream` helper passes its byte-bound argument in the wrong position; Example 58 shows the verified `fs.getBuffer(..., { maxBytes })` workaround.
2. Execution snapshots may contain `principalId`; diagnostics must be privileged or application-redacted.
3. Cross-driver partial failures must be interpreted from the typed `RNFS_PARTIAL_COMMIT` error and reconciliation record, even if an outer operation retained an earlier delivery label.
4. Live S3/S3-compatible/GCS/Azure/external-WebDAV conformance is environment-specific and not claimed as executed.

## Integrity

Generate or refresh the manifest:

```bash
npm run manifest
```

Every distributable file is recorded with byte length, mode, and SHA-256 in `MANIFEST.json`.
