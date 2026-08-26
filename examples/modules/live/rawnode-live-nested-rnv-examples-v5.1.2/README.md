# RawNode Live Nested `.rnv` Components and Communication

This package contains two complete, copy-ready examples built against the
current RawNode Live v5 tree runtime.

## Routes

```text
http://localhost:3000/examples/live-nested-rnv/basic
http://localhost:3000/examples/live-nested-rnv/communication
```

## Example 1 — Basic parent and child

Demonstrates:

- an `.rnv` parent view;
- an `.rnv` child view;
- `@liveChild($component, ...)`;
- typed parent-to-child props;
- a stable child key;
- child-local state;
- `propsUpdating()` / `propsUpdated()`;
- parent rerenders without remounting the child.

Topology:

```text
NestedRnvSimpleParent
└── NestedRnvSimpleChild:key=simple-child:primary
```

## Example 2 — Full communication laboratory

Demonstrates:

- root → child → grandchild nesting;
- repeated keyed grandchildren;
- parent-to-child typed props;
- child-local actions and state;
- child → immediate parent communication;
- parent → root ancestor communication;
- sibling coordination through root-owned props;
- unrelated component communication through `RawNode.signal()`;
- `static listeners` and listener actions;
- subtree mount, removal, and disposal;
- Browser Control Plane commands;
- one canonical RawSocketClient transport.

Topology:

```text
NestedRnvDashboard
├── NestedRnvStatsPanel:key=stats:{projectId}
│   ├── NestedRnvMetricCard:key=metric:requests
│   ├── NestedRnvMetricCard:key=metric:latency
│   └── NestedRnvMetricCard:key=metric:{dynamicId}
├── NestedRnvPublisher:key=publisher:main
├── NestedRnvSubscriber:key=subscriber:a
└── NestedRnvSubscriber:key=subscriber:b
```

## Communication matrix

| Direction | Current source-supported pattern |
|---|---|
| Parent → child | Typed props passed through `@liveChild(...)` |
| Child local interaction | A child action updates only that keyed child |
| Child → immediate parent | Browser command dispatches a bounded CustomEvent; the page module calls the signed parent component by ID |
| Parent → root ancestor | The parent emits a second bounded event after its response; the page module targets the root ID |
| Sibling → sibling | Root records the descendant event and passes a new shared prop revision to each sibling |
| Unrelated component → unrelated component | `RawNode.signal(room, event, data)` plus `static listeners` |
| Multi-tab / clustered fanout | The same room-signal path, subject to configured transport, room policy, and cluster adapter |

RawNode Live currently has no first-class server-side `emitUp()` or
`dispatchTo()` component-event API. The upward bridge in this package is
therefore explicit, bounded, source-supported, and easy to remove once a native
component-event registry is introduced.

## Installation

Copy the package contents into the matching application paths.

The components live below `app/Live`, and every class declares an explicit
`static key`, so normal Live recursive auto-discovery registers them.

When auto-discovery is disabled, register the component keys manually:

```js
const live = app.resolve('live');

live.register('nested-rnv-simple-parent', NestedRnvSimpleParent);
live.register('nested-rnv-simple-child', NestedRnvSimpleChild);
live.register('nested-rnv-dashboard', NestedRnvDashboard);
live.register('nested-rnv-stats-panel', NestedRnvStatsPanel);
live.register('nested-rnv-metric-card', NestedRnvMetricCard);
live.register('nested-rnv-publisher', NestedRnvPublisher);
live.register('nested-rnv-subscriber', NestedRnvSubscriber);
```

When the application serves copied public assets:

```bash
node raw live:publish-assets --clean
```

Start RawNode:

```bash
node raw serve
```

## Expected behavior

### Basic example

1. Click **Change parent message**.
2. The child receives a new `message` prop.
3. The child records a prop-reconciliation cycle.
4. Its `localClicks` value remains unchanged because the stable key preserves
   the child identity.

### Communication example

1. Each MetricCard maintains independent `localClicks`.
2. Parent scale/heading changes reconcile props without resetting child state.
3. Adding a metric mounts one new keyed grandchild.
4. Removing a metric disposes only that keyed grandchild.
5. A MetricCard action reports first to `NestedRnvStatsPanel`.
6. The panel response then reports to `NestedRnvDashboard`.
7. The root increments `sharedPulse`; every metric receives that new prop.
8. The Publisher emits one room signal.
9. Both independently keyed Subscribers process the signal through their
   declared listener action.

## Verification

From this package directory:

```bash
node tools/verify.mjs
```
