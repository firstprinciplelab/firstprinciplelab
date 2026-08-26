# Enterprise Implementation Manifest

## Canonical runtime

- `runtime/HashManager.js`: one state owner and public API coordinator.
- `runtime/HashScope.js`: immutable profile, driver, tenant, deadline, signal, and priority scopes.
- `runtime/KdfScheduler.js`: bounded admission, queue bytes, tenant fairness, cancellation, and drain.
- `runtime/KdfWorkerPool.js`: reusable workers, saturation, cancellation, respawn, and shutdown.
- `runtime/KdfExecutor.js`: native/worker execution and runtime capability detection.

## Password subsystem

- `password/PasswordService.js`: creation, universal verification, upgrade decisions, and safe events.
- `password/drivers/*`: scrypt, PBKDF2, and capability-detected Argon2id.
- `formats/PhcCodec.js`: strict modern record parser/serializer.
- `formats/LegacyCodec.js`: permanent historical record verification.
- `policy/*`: immutable profiles, bounds, custom registry, and production validation.
- `secrets/*`: owned secret buffers and rotating pepper keyring.

## Digest, MAC, and canonical data

- `digest/*`: memory, stream, and file digests with backpressure and limits.
- `mac/*`: constant-time HMAC, streams, explicit encoding, and domain separation.
- `enc/CanonicalEncoder.js`: focused-v1, core-v1, app-v1, and canonical-v2.
- `enc/Encoding.js`: strict codecs, constant-time helpers, CSPRNG, and cleanup.

## Extension and operations

- `plugins/*`: prioritized hooks, timeouts, recursion guards, plugin capabilities, and disposal.
- `observability/*`: bounded metrics, Prometheus, redacted audit, health, diagnostics, and self-tests.
- `operations/*`: calibration, benchmarking, and migration planning.
- `console/*` and `cli/*`: eight operational commands.
- `integrations/*`: RawNode provider and Auth hasher contract.
- `config/*`: production configuration and validation.

## Compatibility adapters

- `index.js`: historical callable facade plus enterprise exports.
- `hash/index.js`: focused class and enterprise manager.
- `core/*`: functional API adapters.
- `app/index.js`: legacy class adapter.
- `workers/*`: historical worker paths retained.

## Quality gates

- `tests/compat`: fixed vectors, old formats, and method-surface parity.
- `tests/security`: parser, buffers, policy, redaction, and config hardening.
- `tests/runtime`: scheduler, workers, and Argon2 capability behavior.
- `tests/enterprise`: fluent APIs, hooks/plugins, calibration, benchmark, and migration planning.
- `tests/integration`: provider and CLI.
- `tests/types`: strict declaration consumer.
- `tools/*`: syntax, import graph, export map, types, and zero-dependency checks.
