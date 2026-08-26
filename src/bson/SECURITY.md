# Security Policy and Hardening Guide

## Supported security profiles

Use `strict` for hostile-input tests and `production` for application deployments. `compat` intentionally preserves legacy behavior and should not be the trust boundary for arbitrary attacker-controlled BSON.

## Resource limits

The hardened codec can bound:

- document and message bytes;
- nesting depth;
- key count;
- array item count;
- string and binary payload bytes;
- total traversal work units;
- retained and leased arena memory;
- stream buffered bytes;
- worker queue size and operation time;
- RawMongo message and write-batch sizes.

Limits are checked before or during traversal so malformed input cannot request unbounded allocation or recursion.

## Accessors and custom serializers

The strict profile reads property descriptors and rejects enumerable getters without executing them. The production profile rejects getters and permits `toBSON()` only for constructors in `toBSONAllowlist`.

Do not place untrusted constructors in that allowlist. A custom serializer executes application code.

## Duplicate keys and prototypes

Strict and production decoding reject duplicate keys and noncanonical array indexes. Strict mode can construct null-prototype objects. The decoder defines `__proto__` as an own data property instead of mutating the target prototype.

## UTF-8 and malformed documents

Document length, containing-document boundaries, CString terminators, value lengths, array terminators, and UTF-8 validation are checked. Malformed-input errors carry stable codes and byte offsets where available.

## Randomness

Production-oriented profiles do not silently fall back to `Math.random()` for identifiers. A cryptographic random-source failure is treated as an error.

## Borrowed memory

A document view or leased encoding may point into reusable memory. Never expose a borrowed view beyond its owner’s lifetime. Call `retain()` or `toOwnedBuffer()` before passing data to a longer-lived cache, queue, callback, or another thread.

## Workers

Worker queues are bounded. Operations have timeouts and support `AbortSignal`. An aborted in-flight codec operation terminates and replaces its worker because JavaScript worker execution cannot otherwise be interrupted safely.

## RawMongo

The integrated codec validates OP_MSG lengths and sections, can verify CRC-32C, honors negotiated MongoDB size limits, and splits write batches before encoding. Socket backpressure still belongs to the RawMongo connection layer: stop producing additional batches when `socket.write()` returns `false` and resume after `drain`.

## Reporting vulnerabilities

Do not disclose a suspected BSON parsing, memory ownership, or wire-protocol vulnerability publicly before maintainers can assess it. Include a minimal BSON sample, active profile, Node.js version, stack trace, and whether the bytes came from a trusted or untrusted source. Do not include production credentials or customer data.
