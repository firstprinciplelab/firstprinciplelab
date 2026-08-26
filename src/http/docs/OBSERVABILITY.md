# Observability

## Context and tracing

Enterprise requests receive a bounded request ID and parse valid W3C `traceparent` headers. The shared context is available as `req.context` and through `app.context()` inside an enabled `AsyncLocalStorage` scope.

Never trust arbitrary incoming request IDs at an untrusted edge without setting the request-ID trust policy appropriately.

## Hooks

Supported phases include registration, ready, request, pre-routing, pre-handler, send, response, error, timeout, drain, and close. Hooks are priority ordered. Empty phases compile to `null`, and safe profiles isolate hook diagnostics where appropriate.

## Access logs

```js
app.use(accessLog({
  logger,
  slowMs: 250,
  includeHeaders: false,
  stripQuery: true,
}));
```

Records use route names or normalized route patterns, request IDs, status, duration, TTFB where available, bytes, client abort classification, and remote address. Query strings and sensitive headers should remain excluded unless an application supplies an explicit redactor.

## Metrics

The built-in collector produces snapshots and Prometheus text. Dynamic route labels are capped and overflow into `other`.

Key series include:

- request, method, route, and status totals
- active requests and connections
- client/server errors, aborts, and timeouts
- request and response bytes
- duration and TTFB histograms
- route matching and body parsing summaries
- compression input/output and saved bytes
- event-loop p50/p95/p99 delay

## Diagnostics

Diagnostics use a bounded ring, code counters, value truncation, cycle handling, and sensitive-key redaction. Late handler failures, duplicate continuations, route duplicates, parser failures, lifecycle failures, and client parser errors are recorded without growing memory indefinitely.
