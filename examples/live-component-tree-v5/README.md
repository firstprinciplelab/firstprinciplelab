# RawNode Live v5 Component Tree Example

This example exercises the Phase 1 server-authoritative component-tree contract:

```text
ProjectDashboard (root)
└── StatsPanel (stable key: stats:{projectId})
    ├── MetricCard (stable key: metric:requests)
    ├── MetricCard (stable key: metric:latency)
    └── MetricCard (stable key: metric:{id})
```

It demonstrates:

- required, defaulted, immutable, coercing, bounded, and sensitive props;
- root, child, and grandchild signed snapshot identities;
- repeated children with mandatory stable keys;
- child-local state that survives parent prop updates;
- targeted descendant replacement rather than whole-tree remounting;
- keyed sibling insertion and removal;
- recursive subtree disposal exactly once;
- a full-page and SDSPA-compatible `Router.live(...)` route;
- one canonical Live registry and one canonical RawSocketClient transport.

## Install into an application

Copy the `app/Live` files and route file to the corresponding application paths. The normal Live component discovery paths register all three classes. Applications using explicit registration can use the existing runtime API:

```js
const live = app.resolve('live');
live.register('project-dashboard', ProjectDashboard);
live.register('stats-panel', StatsPanel);
live.register('metric-card', MetricCard);
```

Start the canonical server:

```bash
node raw serve
```

Open:

```text
/examples/live-component-tree-v5
```

In the browser console, inspect the server-projected tree:

```js
RawNode.liveTree(document.querySelector('[raw-name="project-dashboard"]').dataset.rnTreeId)
RawNode.browserStats().components
```

## Expected behavior

1. Clicking a MetricCard’s local counter updates only that card.
2. “Update child props” replaces the affected StatsPanel and MetricCard projections while retaining each MetricCard’s `localClicks` state.
3. “Add keyed child” mounts one new MetricCard without remounting existing cards.
4. “Remove …” disposes only the selected keyed child.
5. “Mount/unmount subtree” recursively disposes or recreates the StatsPanel subtree.
6. The `tenantToken` prop never appears in the public signed prop projection.

The canonical and portable explicit registration API remains `live.register(name, ComponentClass)`.
