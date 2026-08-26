# Validation

The enterprise source is guarded by executable compatibility, security, runtime, integration, operations, and declaration tests.

## Final gates

- JavaScript syntax checking across the complete source tree.
- Import-graph validation for every safe ESM module.
- Package export-map and declaration-target validation.
- Strict TypeScript consumer compilation.
- Zero-dependency package-contract validation.
- Fixed compatibility vectors for focused-v1, core-v1, and app-v1.
- Universal verification tests for all released legacy password formats.
- Method-surface parity for focused and legacy classes.
- Strict parser and stored-cost rejection tests.
- Secret-buffer ownership and deep-redaction tests.
- Scheduler, per-tenant admission, abort, worker reuse, and graceful-drain tests.
- Hook, plugin, metrics, health, CLI, provider, calibration, benchmark, and migration-plan tests.
- Native Argon2id execution tests on capable Node runtimes and explicit-unavailable tests elsewhere.

## Last validated environment

- Date: 2026-07-14
- Node: 22.16.0
- OpenSSL: 3.0.16
- Result: 32 tests passed, 0 failed, 1 capability-dependent Argon2id test skipped.
- Doctor/self-test: passed.
- Zero external dependencies: passed.

The Argon2id test skip is expected on Node 22 because native `crypto.argon2` is unavailable. The same test runs automatically on a capable runtime; selecting Argon2id on an incapable runtime is also tested to fail explicitly without fallback.

Run the full gate locally with:

```bash
npm run check
npm run check:types
npm test
npm run ci:zero-deps
npm run doctor
```
