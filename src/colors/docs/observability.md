# Observability

Every runtime owns independent metrics, health, and diagnostic state. Metrics
are optional and do not require a monitoring package.

```js
const snapshot = Colors.metrics();
const health = Colors.health();
const text = Colors.prometheus({ prefix: 'rawnode_colors' });
```

## Metric families

The enterprise layer records:

- style applications and color-level degradation
- generated, stripped, and written bytes
- color parsing and style compilation cache activity
- hyperlinks and security removals
- plugin and hook lifecycle failures
- terminal queue depth, drain pressure, coalesced frames, and dropped frames
- active sessions and components
- render and component timing observations

Labels are escaped for Prometheus text exposition. Snapshots are copies and can
be reset without replacing the runtime.

## Health and snapshots

`health()` returns an operational summary suitable for a health endpoint.
`snapshot()` adds themes, aliases, plugins, renderers, data sources, hooks, and
terminal state for debugging. `doctor()` adds capability and compatibility
information.

Do not expose snapshots containing application-defined plugin metadata to an
untrusted endpoint without applying the application's normal redaction policy.
