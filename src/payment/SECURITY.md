# Security Policy

## Payment-data boundary

RawNode Payment accepts provider tokens, payment-method IDs, customer IDs, mandates, and non-sensitive metadata. It rejects raw primary account numbers and card security codes by default. Do not weaken this boundary in production.

## Secrets

Provider credentials are resolved from trusted configuration or tenant-aware credential resolvers. Never choose credentials from request payloads. Do not log authorization headers, API keys, tokens, payment sources, account numbers, or raw provider bodies.

## Encryption

The included keyring uses AES-256-GCM with random 96-bit IVs, authentication tags, associated-data support, key identifiers, and rotation. Production keys must be exactly 32 bytes and must come from a secret-management boundary.

## Webhooks

Verify signatures over the exact raw body. Configure timestamp tolerance and multiple active secrets during rotation. Store provider event IDs before processing. A successful HTTP acknowledgement means the event was durably accepted, not necessarily fully processed.

## Idempotency

Every financial write needs an idempotency key tied to a stable business operation. Keys are hashed before observability/audit storage. A key reused with different request data is rejected.

## Reporting vulnerabilities

Report security issues privately to the RawNode maintainers. Include affected versions, reproduction conditions, and potential impact without including live credentials or customer payment data.

Formal PCI DSS or other compliance status requires organizational controls and independent assessment; software design alone is not a certification.
