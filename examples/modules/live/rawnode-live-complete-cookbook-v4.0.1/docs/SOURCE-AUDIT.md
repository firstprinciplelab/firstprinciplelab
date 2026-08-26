# RawNode Live Source Audit and Canonical Runtime Map

## Audit rule

This package treats the copied v4.0.1 implementation under `vendor/` and the latest uploaded configuration and browser entrypoints under `reference/` as the implementation authority. Older aggregate snippets, copied provider files, legacy `WebSocketClient` wrappers, and older Reactive Live transports are reference material only unless the current package/import maps, provider, layout, asset publisher, or tests route execution through them.

## Canonical map

| Surface | Classification | Canonical location | Reason |
|---|---|---|---|
| Server root | Preferred public server API | `vendor/rawnode-live/server/src/index.js` | Current `#live` root and package export target |
| Server provider | Preferred framework provider | `vendor/rawnode-live/server/src/LiveServiceProvider.js` | Owns bindings and lifecycle |
| Foundation provider | Compatibility API | `src/foundation/providers/LiveServiceProvider.js` in the application | Re-exports the module-local provider; it is not a second implementation |
| Browser entry | Preferred browser entry | `resources/assets/js/live.js` | Active Live layout script and v4 Browser Control Plane installer |
| Browser modules | Preferred browser API | `resources/assets/js/live/browser/index.js` and `resources/assets/js/live/**` | Exported by `rawnode/live/browser` and import-map aliases |
| Physical browser transport | Preferred transport | RawSocketClient via `LiveClientTransport` | Owns socket, reconnect, ACKs, heartbeat, backpressure, and transport queue |
| Live page adapter | Full-page adapter | `resources/assets/js/rawnode-live-page.js` | Reads page config and coordinates full-page Live lifecycle |
| SDSPA runtime | SDSPA adapter | `resources/assets/js/rawnode-sdspa.js` | Owns document-level navigation, history, head, assets, and mount/unmount |
| Reactive runtime | Optional local execution engine | `resources/assets/js/rawnode-reactive.js` and import-map modules | Owns local signals, effects, directives, and client components |
| Legacy `rawFetch.js` WebSocket client | Legacy browser runtime | Reference only for migration | The current Live entry imports `LiveClientTransport`, not this wrapper |
| Older Reactive Live connection runtimes | Compatibility/internal | Do not recommend directly | They must not create a second physical socket |

## Version distinction

RawNode Live has two different versions that must not be conflated:

- Browser Control Plane release: `4.0.0` in `RAWNODE_LIVE_BROWSER_VERSION`.
- Live wire protocol: version `3`, with supported versions `[3, 2, 1]`.

Protocol negotiation selects a mutually supported wire version. Browser release numbering describes the client feature generation.

## Canonical ownership

```text
RawNode View          initial HTML, layouts, import maps, page assets
RawNode Live server   trusted component state, actions, rooms, persistence
Live protocol v3      packets, capabilities, delivery and reconciliation
Live browser v4       components, ownership, patches, forms, batching, offline
RawNode Reactive      optional local-only signals, effects, directives, islands
RawSocketClient       one physical WebSocket, reconnect, ACKs, heartbeat, queue
SDSPA                 document navigation, head, history, assets, page lifecycle
```

## Findings that affect examples

1. Explicit action exposure, action middleware, and action validator callbacks are enforced by `LiveRuntime`.
2. `LiveActionDefinition.auth()`, `.can()`, and `.rateLimit()` store policy metadata. The current runtime does not independently enforce those fields; the production examples therefore use a real action middleware bridge.
3. `MemoryLiveStateStore.compareAndSwap()` reports conflict through `{ ok: false, conflict: true, ... }`; it does not throw.
4. Terminal optimistic transactions are removed from `LiveOptimisticManager`.
5. `LiveTabCoordinator.claim()` returns a boolean.
6. Upload extension allowlists use values such as `.txt`, including the leading dot.
7. `LiveFormController.register()` accepts initial browser values through `values`, and the returned API exposes `snapshot()` rather than separate `values()` and `dirty()` methods.
8. Server `LiveForm` shallow-copies its initial object; nested dirty comparison can share nested references. The guide demonstrates nested validation but does not claim complete nested dirty tracking.
9. `LiveCluster` handles peer `broadcast` envelopes through `runtime.onClusterBroadcast(payload)` and ignores its own node envelope.
10. Same-process resume is signed and scoped but is not durable cross-process recovery.
