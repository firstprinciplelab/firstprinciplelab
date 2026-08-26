# Validation Matrix

| Area | Automated coverage |
|---|---|
| v1 compatibility | Default documents, five blocks, six operations, HTML article contract, unknown-block preservation |
| Concurrency | 50 writers on one version, exactly-once retry, payload collision, tenant scope |
| Recovery | stale lease claim, worker loss after CAS, idempotent revision/outbox finalization |
| Security | URL normalization, trusted HTML, prototype-pollution filtering, duplicate block IDs, actor authority |
| Protocol/HTTP | bounded JSON, media type, route identity, ETags, 304, `If-Match`, structured errors |
| Realtime | authentication, scoped membership, operation acknowledgements, listener teardown |
| Client state | coalescing, acknowledgement rebase, remote rebase, replay gaps, undo/redo, bounded persistence |
| Packaging | root/client/testing/config imports, zero dependencies, declaration targets |
| Installation | dry-run planning, aliases, exports, provider registration, source/config/migration copy |
| Types | strict TypeScript `NodeNext` consumer compilation |

## Commands

```bash
npm run check
npm test
npm run check:types
npm run validate
npm run bench
```

## Deployment-only validation still required

This artifact cannot emulate the target application's live RawMongo topology, Redis deployment, authentication policy, reverse proxy, actual RawNode WebSocket server, or browser DOM. Before production promotion, run the included suite inside the framework, execute the enterprise migration against a staging database, run `editor:doctor`, and perform browser/realtime tests under the deployment configuration.


## Benchmark interpretation

`npm run bench` is a repeatable local baseline, not a cross-framework marketing result. It uses memory repositories so database/network latency does not obscure editor-kernel cost, yields cooperatively between bounded work slices, and records the exact runtime and workload in its JSON output. Compare releases on the same machine and Node.js version.
