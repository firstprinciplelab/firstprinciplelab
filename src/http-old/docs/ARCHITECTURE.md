# Architecture

## Request flow

```text
TCP socket
  → node:http or node:https parser
  → managed server limits and connection registry
  → RawRequest + RawResponse
  → request context / cancellation / metrics
  → application hooks
  → PrefixTrie middleware candidates
       + RouteTrie endpoint candidates
  → registration-order merge dispatcher
  → parameter callbacks and route pipeline
  → controller or handler
  → onSend serialization / stream / file responder
  → optional compression
  → native socket backpressure
  → finish / close / abort cleanup
```

## Compatibility facades

The historical files remain public facades. Internal subsystems are separated by responsibility, but the default export remains callable and existing static helpers remain properties of that function. `app.listen()` continues to return the native server.

## Router

Middleware and endpoint routes have different matching requirements, so RawNode retains two tries:

- `PrefixTrie` returns every middleware prefix match and its matched length.
- `RouteTrie` returns complete static, parameter, wildcard, `ALL`, and HEAD-fallback matches.

Candidates are merged by monotonically increasing registration order. This preserves the framework's temporal semantics rather than imposing static-path precedence after the fact.

Each route owns its parameter-key list, constraints, domain rule, version, middleware, timeout, metadata, tags, and name. Freezing compiles reusable handler pipelines and produces an immutable route manifest.

## Dispatcher invariants

- Continuations are exactly-once.
- Synchronous and asynchronous `router.param()` callbacks cannot re-enter mutable state incorrectly.
- A Promise rejection after `next()` is diagnosed as a late error rather than dispatching twice.
- Request frames restore URL, parsed URL, `baseUrl`, path params, and domain params once.
- Error handlers and ordinary handlers are selected by their established middleware signature.
- Route and request deadlines abort the shared request context.

## Request context

A context is created for every managed request so cancellation and cleanup remain available. `AsyncLocalStorage` is entered only in profiles that enable it. The context tracks IDs, W3C trace parent data, route identity, start times, deadline, abort controller, request/response references, and cleanup callbacks.

## Managed server

The server layer wraps—not replaces—Node's server API. It tracks native sockets, upgraded sockets, active requests, deadlines, parser errors, capacity, readiness, drain state, and close state. Graceful close stops admission, closes idle keep-alive sockets, waits for accepted work, aborts at the deadline, closes upgrades, and notifies application plugins.

## Untrusted data boundaries

- URL parsing limits query keys and request-target size.
- Body readers enforce wire and decoded sizes separately.
- JSON workers have bounded queues and lifecycle management.
- Multipart parses incrementally and deletes partial artifacts on failure.
- File responses enforce lexical and optional realpath containment.
- Compression probes only a bounded prefix.
- Diagnostics redact and truncate values.
- Metrics cap dynamic labels.
- Rate-limit and file metadata stores are bounded.

## Extensibility

Plugins, hooks, decorators, handler resolvers, middleware aliases, upgrade handlers, custom error/not-found renderers, file responder injection, security policies, logger injection, and metric callbacks are additive. Empty hook phases compile to no work in the request path.


## Protocol adapters

The native HTTP/1 server remains the primary optimized transport. Node embedding and WHATWG Fetch adapters reuse the same application contract. HTTP/2 is implemented as a separate bounded adapter that converts streams through the Fetch bridge with explicit request and response caps, tracks sessions and active streams, sends GOAWAY during drain, and streams response bodies with backpressure. This keeps protocol-specific compatibility work out of the HTTP/1 dispatcher.
