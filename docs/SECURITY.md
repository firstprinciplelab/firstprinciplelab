# RawNode Monitor security model

## Default posture

- Production Studio is disabled by default.
- Remote ingestion is disabled by default.
- Cluster bridging is disabled by default.
- TLS certificate verification is enabled for HTTP and OTLP exporters.
- URLs containing embedded credentials are rejected.
- Secrets and credential-shaped values are redacted before admission or persistence.
- Trace, span, request, and correlation identifiers are preserved so redaction does not destroy observability.

## Data minimization

Do not record request bodies, authorization headers, cookies, passwords, payment credentials, session secrets, private keys, or unrestricted user objects. Instrument stable identifiers and operational metadata instead. Tenant and user identifiers can be hashed through configuration.

Telemetry serialization enforces maximum depth, keys, arrays, string bytes, and total payload bytes. Dangerous prototype keys are omitted. Error stacks are profile-controlled and bounded.

## Studio

Studio uses one protected prefix and a bounded rate limiter. Local-only mode accepts loopback clients. Remote access requires a timing-safe bearer-token check or an injected authorizer. Credentials are never placed in EventSource URLs; token-authenticated browsers use bearer-backed polling. The page uses external assets and a data-only boot contract so it does not require inline script execution.

State-changing Studio calls enforce authorization and same-origin policy. SSE clients have bounded backpressure accounting; a client that cannot drain within its byte budget is disconnected rather than accumulating memory.

## Remote export and ingestion

HTTP export supports HMAC authentication over the final transmitted bytes, including compression. Request and response sizes, batch size, retries, deadlines, and redirects are bounded or denied by policy. Use dedicated secrets and rotate them independently of application keys.

Signed cluster envelopes include namespace, timestamps, nonces, and integrity verification. Fleet transport remains optional and should use a dedicated Redis namespace and secret.

## Persistence and retention

RawMongo records receive an absolute `expiresAt` timestamp. JSONL retention and rotation are asynchronous and root-constrained. Diagnostic bundles are redacted and bounded. Storage paths and Studio assets are resolved within configured application roots.

## Operational recommendations

1. Keep Studio and remote ingestion disabled unless needed.
2. Restrict metrics and Studio routes at the network edge in addition to application authorization.
3. Use `MONITOR_STORAGE_REQUIRED=true` only after database migrations and connectivity have been validated.
4. Use a low production trace sample rate, then raise it temporarily through controlled configuration during incident response.
5. Alert on Monitor's own dropped signals, failed batches, exporter failures, queue high-water marks, and collection errors.
6. Run `node raw monitor:doctor --deep` after every deployment or configuration change.
