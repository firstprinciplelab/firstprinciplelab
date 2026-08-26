# Security Model

## Password records

RawNode Hash serializes modern password records with strict PHC-style codecs. Before any expensive work is accepted, the parser validates total length, algorithm identifier, parameter syntax, duplicate parameters, unknown parameters, safe integer bounds, salt length, output length, and canonical base64url encoding.

Creation policy and verification-acceptance limits are separate. A record can be considered stale without being allowed to request unbounded CPU or memory.

## Algorithms

- scrypt is available through Node's asynchronous crypto API and reusable workers.
- PBKDF2-HMAC-SHA-256 is available for compatibility and FIPS-oriented policy.
- Argon2id is capability detected when the Node runtime exposes native Argon2. Selecting it on an unsupported runtime fails explicitly; RawNode never silently falls back.
- Content digests are limited to the configured SHA-256, SHA-512, and optional BLAKE2b-512 set.
- Enterprise HMAC is limited to SHA-256 and SHA-512.

## Pepper ownership and rotation

Secrets are stored in owned `SecretBuffer` instances. RawNode copies caller-provided buffers, so cleanup never mutates caller memory. Replaced and retired local keys are zeroed where practical.

Key IDs are non-secret metadata. New records can identify the key used for creation, allowing bounded verification and deterministic rotation. Resolver-backed keys support tenant-aware external secret systems.

Do not place pepper values in the same database as password records.

## Constant-time comparisons

Derived keys and MACs use length-oblivious constant-time comparison helpers. Invalid encodings are rejected before comparison. Verification results do not disclose whether a failure came from a salt, key identifier, or digest mismatch.

## Resource exhaustion controls

The KDF scheduler enforces:

- global active concurrency;
- per-tenant active concurrency;
- maximum queued operations;
- maximum queued secret bytes;
- queue deadlines;
- operation deadlines;
- abort signals;
- priority classes;
- graceful drain and forced shutdown behavior.

The worker pool enforces a fixed worker count and maximum pending work. A cancelled active worker is terminated and replaced; a late native result is wiped and discarded.

Stream digests and HMAC enforce backpressure, byte limits, deadlines, and abort signals.

## Logging and observability

`HashAudit` performs deep, case-insensitive, depth-bounded redaction. Health, doctor, metrics, events, and migration plans never include raw passwords, peppers, HMAC keys, raw tokens, derived password bytes, or complete password records.

Keep metric labels low-cardinality. RawNode allowlists labels and caps total series.

## Hooks and plugins

Hook handlers receive safe metadata. Hook timeouts, depth limits, `once`, priority, error policies, and recursion guards prevent instrumentation from destabilizing cryptographic operations. Plugins are named, deduplicated, capability checked, and disposable.

## Production recommendations

1. Use `balanced`, `hardened`, or an explicitly calibrated policy.
2. Configure a separately managed pepper keyring.
3. Set queue and tenant limits based on authentication capacity.
4. Run `hash:doctor` and `hash:self-test` during deployment validation.
5. Calibrate on production-class hardware, then review cost at regular intervals.
6. Upgrade records only after successful authentication.
7. Use explicit HMAC context labels for domain separation.
8. Keep `testing` policy out of production; RawNode rejects it automatically.

## Reporting vulnerabilities

Report suspected vulnerabilities privately to the RawNode security contact used by your organization. Do not open a public issue containing secrets, exploit payloads, or production password records.
