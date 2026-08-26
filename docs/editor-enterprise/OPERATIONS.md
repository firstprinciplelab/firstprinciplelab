# Production Operations

## Readiness

Run `node raw editor:doctor`, the enterprise tests, and the static release check before enabling Studio. Verify document and transaction bindings, HTTP/WS routes, View/import-map registration, origin policy, auth middleware, storage indexes, and outbox consumers.

## Metrics

Suggested counters/timers include join latency, transaction commit latency, CAS conflicts, rebase drops, ACK timeouts, queue depth, reconnect count, presence members, comment operations, workflow transitions, and snapshot size.

## Scaling

Keep WebSocket connections sticky only when the current RawNode WS deployment requires it. Presence is ephemeral and may bridge through the existing Redis pub/sub module. Document commits remain repository/CAS authoritative. Outbox events should be idempotent across workers.

## Recovery

Clients reconnect through RawSocketClient, rejoin the document room, request deltas after their last server version, rebase queued local transactions, and continue draining the bounded queue. Snapshot fallback is used when retained deltas are insufficient.
