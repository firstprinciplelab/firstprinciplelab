# RawNode Live Environment and Dotenv Layering

## Shared development layer

The supplied development contract is reproduced at `env/development/48-live-sdspa.env`. It contains non-secret defaults for Live internal routes, health, metrics, clustering state, tracing, and SDSPA behavior.

RawNode dotenv layering should place shared defaults below machine-local and secret layers. A typical precedence is:

```text
shared defaults
    < environment defaults
    < local developer overrides
    < deployment/runtime overrides
    < secret layer
```

`LIVE_SECRET` or the key-ring secrets belong in the secret layer. They must not be committed in a shared `.env` file.

## Supplied Live keys

| Variable | Owner | Meaning |
|---|---|---|
| `LIVE_BOOT_SUMMARY` | Live provider | Development boot summary when supported by provider configuration |
| `LIVE_INTERNAL_ROUTES` | Live provider | Master switch for internal Live routes |
| `LIVE_HEALTH_ROUTE` | Live provider | Health route exposure, subject to internal-route policy |
| `LIVE_METRICS_ROUTE` | Live provider | Metrics route exposure, subject to internal-route policy |
| `LIVE_CLUSTER_ENABLED` | Live provider | Starts cluster integration only under a server-owning lifecycle |
| `LIVE_CLUSTER_CHANNEL` | Live cluster | Redis Pub/Sub channel when clustering is enabled |
| `LIVE_TRACE` | Live server and page config | Enables trace-oriented diagnostics; false leaves bounded metrics available but avoids verbose tracing |

When `LIVE_CLUSTER_ENABLED=false`, the application remains single-node for Live fanout. Redis may still be used for state if `LIVE_STATE_DRIVER=redis`.

## Supplied SDSPA keys

The `SDSPA_*` variables are consumed by SDSPA, not by Live’s component action protocol. `SDSPA_TARGET` must match the page-content root, and `SDSPA_LAYOUT_TARGET` must match the layout region. The selector values remain quoted so characters such as `#` are unambiguous dotenv values.

`SDSPA_ALLOWED_PREFIXES=/` establishes an allow boundary and `SDSPA_DENY=/admin/impersonate` removes a sensitive path from interception. Deny rules win for matching paths. `SDSPA_LAYOUT_ON_SPA=true` requests layout-region data in SDSPA responses. The configured `/assets/js/rawnode-sdspa.js` must exist in the published asset tree.

When SDSPA is active, it owns document navigation. Live page configuration disables broad Live SPA interception, and Live components are rediscovered after SDSPA emits its post-commit update lifecycle.

## Important current Live variables

The current `config/live.js` verifies environment controls for:

- `LIVE_SECRET`, `RAWNODE_LIVE_SECRET`, or `APP_KEY`;
- `LIVE_TRACE`, `LIVE_DEFAULT_ROOM`, `LIVE_SPA_TARGET`;
- packet, action, HTML, parameter, event, and snapshot TTL limits;
- `LIVE_EXPLICIT_ACTIONS`, `LIVE_ACTION_TIMEOUT_MS`;
- component binding, identity-scope requirement, and clock skew;
- room default policy;
- state driver, prefix, lock TTL/wait, and history;
- metrics prefix/history;
- idempotency and delivery entry/TTL/result limits;
- scheduler concurrency and queue bounds;
- batch limits;
- browser patch, state, transition, command, batch, stream, optimistic, offline, tab, upload, and diagnostic limits;
- resume entries and TTL;
- Live page layouts, targets, scripts, styles, asset policy, client WebSocket path, auth mode, token policy, action timeout, and click lock.

The complete source-verified configuration is preserved at `reference/config/live.js`.
