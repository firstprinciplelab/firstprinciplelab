# Changelog

## 2.0.0-enterprise.0

### Compatibility

- Preserved the callable v1 application, router API, static middleware surface, native server return value, route ordering, mount restoration, and error middleware conventions.
- Added explicit `compat`, `safe`, `strict`, `enterprise`, and `ultra` profiles.

### Correctness

- Replaced fragile route continuation with exactly-once dispatch.
- Repaired ordinary route `next()`, error forwarding, parameter callback re-entrancy, late Promise rejection handling, and nested request-frame restoration.
- Added automatic OPTIONS/405 behavior outside compatibility mode.

### Routing and DX

- Added named routes, URL generation, groups, middleware aliases, constraints, domain placeholders, versions, deadlines, metadata, tags, resource routes, manifests, diagnostics, and route freezing.

### Production runtime

- Added managed HTTP/HTTPS lifecycle, capacity limits, parser error responses, `Expect: 100-continue`, upgrade registry, health, diagnostics, readiness, graceful drain, and opt-in signal management.
- Added Node embedding, WHATWG Fetch/serverless, and isolated HTTP/2 adapters without adding protocol branches to the HTTP/1 hot path.
- Unified managed-server and adapter request lifecycles so context, cancellation, response hooks, metrics, diagnostics, and error accounting remain consistent across transports.
- Added an instrumentation-free compatibility/ultra request path that dynamically falls back to the full lifecycle whenever runtime hooks, metrics, context, plugins, decorators, or security layers are enabled.

### Input, files, and compression

- Added bounded body reading, decompression limits, JSON worker pools, NDJSON, and streaming multipart cleanup.
- Unified static files, sendFile, and downloads under a hardened responder with containment, conditional requests, ranges, and precompressed assets.
- Added quality-aware compression negotiation and bounded stream probing.

### Security and observability

- Added secure headers, CORS, trusted proxies, Host policy, request limits, and bounded rate limiting.
- Added request context, cancellation, trace parsing, hooks/plugins, access logging, redacted diagnostics, Prometheus metrics, TTFB, body/route timing, compression savings, and event-loop monitoring.

### Distribution

- Added first-party declarations, conditional package exports, doctor CLI, native benchmark harness, operations documentation, and zero-runtime-dependency checks.
