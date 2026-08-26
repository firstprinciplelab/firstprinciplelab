# Changelog

## 2.0.0

### Added

- ESM-first `HttpClient`, `HttpFacade`, `RequestBuilder`, `HttpResponse`, and `AxiosManager`
- Compatibility-preserving CommonJS root
- Canonical HTTP/1.1 and optional HTTP/2 transports
- Connection pooling and transport diagnostics
- Backpressure-aware streamed uploads and responses
- JSON, text, binary, form, multipart, NDJSON, and SSE codecs
- Gzip, deflate, and Brotli response decoding with expansion limits
- Queue, connect, headers, body-idle, and total deadlines
- AbortSignal propagation through queueing, transport, retries, decoding, and workers
- Retry classification, delivery-state tracking, jitter, Retry-After, and retry budgets
- Per-origin circuit breakers and bounded scheduler bulkheads
- HTTP cache semantics, validators, stale policies, bounded storage, and coalescing
- SSRF policy, DNS validation, address pinning, redirect revalidation, and redaction
- Metrics, health, Prometheus output, diagnostics channels, and flight recorder
- Named clients, interceptors, plugins, macros, and RawNode service provider
- Request fakes, sequences, recording, assertions, and stray-request prevention
- Bounded JSON worker pool
- CLI doctor, config, clients, request, pools, and benchmark workflows
- First-party declaration files and package export validation
- Contract, unit, security, integration, package, and type tests

### Compatibility

- Preserved the V1 constructor, root exports, `Transform` identity, callbacks, events, histories, data-only return values, and all 88 captured prototype methods.
- Isolated the original implementation under `src/compat/v1`.

### Repaired

- Duplicate class method shadowing
- Split HTTP/HTTPS and uppercase/lowercase implementations
- Unconditional JSON parsing
- Missing request-side error settlement
- Broken iterable decoder defaults
- Broken compression and unauthenticated legacy encryption paths
- Incomplete teardown and listener ownership
- Cache helper call-shape mismatches
