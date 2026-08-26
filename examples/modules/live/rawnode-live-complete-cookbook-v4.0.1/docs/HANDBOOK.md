# RawNode Live Handbook and Cookbook

This handbook is grounded in the copied canonical v4.0.1 server and browser source. It distinguishes source-verified behavior, Node-tested behavior, browser integration, and deployment requirements. Start with the Counter in Section 6, then use the task-oriented examples under `examples/live/`.

## 1. Source Audit and Canonical Runtime Map

The active server root is `src/live/src/index.js`; the active provider implementation lives with the Live module; the Foundation provider is a compatibility re-export. The active browser entry is `resources/assets/js/live.js`, which imports `LiveClientTransport`, the operation journal, protocol helpers, loading state, and the Browser Control Plane. The current client release is v4 while the negotiated wire protocol remains v3.

RawSocketClient owns the physical WebSocket, reconnect, acknowledgements, heartbeat, backpressure, and transport queue. Live owns component/protocol behavior. SDSPA independently owns document navigation. See [SOURCE-AUDIT.md](./SOURCE-AUDIT.md).

## 2. Server, Protocol, Browser, Page, and Enterprise Boundaries

```text
Server component core
  trusted state, actions, middleware, validation, render, persistence, rooms

Protocol v3
  hello, capability negotiation, action/batch, ACK, response, status, cancel,
  resume, room, signal, navigation, ping/pong, structured error

Browser runtime v4
  component index, pending actions, operation journal, ownership, patches,
  local state, commands, batching, streams, optimistic/offline/tabs/forms/uploads

Full-page Live
  initial HTTP SSR, Live layout, page config, Live page adapter

SDSPA
  document navigation, history, head, assets, page modules, scroll, fallback

Enterprise runtime
  Auth, Session, Access, tenant scope, Redis state/fanout, Events, health,
  metrics, Console, deployment and graceful shutdown
```

Browser state may predict or optimize presentation, but signed server state remains authoritative. Reactive state is local execution state, never authorization evidence.

## 3. Verified Public API, Imports, Globals, and Bindings

The complete lists are in [API-REFERENCE.md](./API-REFERENCE.md). Normal server examples import from `#live`; published consumers use `rawnode/live`. Browser modules use `#rawnode-live/browser`, `#ws`, and Reactive aliases from the import map. The browser `#live` alias is retained for the Reactive Live bridge and must not be confused with the server `#live` package import.

Provider bindings include the runtime, registry, room policy, state, operation ledger, scheduler, resume registry, protocol router, cluster, pages, metrics, and command services. Application helpers are `app.live()`, `app.liveComponent()`, `app.livePages()`, and `app.livePage()`.

## 4. Environment and Dotenv Layering

Use `env/development/48-live-sdspa.env` as shared non-secret development defaults. Put `LIVE_SECRET` or key-ring secrets in a higher-precedence secret layer. Test and production examples are included under `env/`.

Internal routes are controlled by the master and route-specific switches. Health and metrics are useful in development, but production must disable or protect them. Cluster disabled means no Live Pub/Sub fanout loop; it does not prevent use of Redis for state. See [ENVIRONMENT.md](./ENVIRONMENT.md).

## 5. Installation and Asset Publication

Use current commands:

```bash
node raw live:install
node raw live:publish-assets --clean
node raw live:pages:install
node raw live:pages:doctor
```

The asset publisher must emit `live.js`, the complete `live/**` graph, and `rawnode-ws/client/**`. A deployment is invalid if any relative import from the published entry cannot resolve. `examples/live/01-install-and-assets` includes an executable graph check.

## 6. 60-Second Counter Quick Start

**File**: `app/Http/Live/Counter.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveComponent, action } from '#live';

export default class Counter extends LiveComponent {
  static key = 'counter';
  static view = 'live.counter';
  static explicitActions = true;
  static actions = { increment: action(), decrement: action(), reset: action() };

  async mount(props = {}) {
    await super.mount({ count: Number(props.count || 0), step: Number(props.step || 1) });
  }

  increment() { this.state.count += this.state.step; }
  decrement() { this.state.count -= this.state.step; }
  reset() { this.state.count = 0; }
}
```

The complete component, view, route, expected packets, failure behavior, and test are in [02-counter](../examples/live/02-counter/README.md).

## 7. Component Registration, Rendering, and Lifecycle

Register explicitly with `runtime.register(name, ComponentClass)` or use the provider’s current discovery paths `app/Http/Live` and `app/Live`. Naming is kebab-oriented; explicit static keys avoid ambiguity. Render through `runtime.renderComponent()` or `app.liveComponent()`.

Current lifecycle methods include `boot`, `mount`, `hydrate`, `hydrated`, `dehydrate`, `dehydrateHook`, `beforeAction`, `afterAction`, `rendering`, `rendered`, `exception`, and `destroy`, plus browser-event collection. `examples/live/03-component-rendering` and `04-lifecycle` contain complete call-order tests.

## 8. Actions, Authorization, Middleware, and Validation

Production should use explicit action exposure. `action()` provides public/private, auth metadata, ability metadata, middleware, rate metadata, validator callback, and delegated handler configuration.

The current runtime enforces exposure, middleware, and validator callbacks. It does not independently enforce `requiresAuth`, `ability`, or rate metadata. Use a middleware bridge like `examples/live/05-actions/app/Http/Live/Middleware/EnforceLiveActionPolicy.js` or the enterprise workspace policy. Never rely on a browser check for authorization.

## 9. Directives, Modifiers, Polling, and Intersection

The source-verified directive aliases and modifiers are documented in [DIRECTIVES.md](./DIRECTIVES.md). Loading state uses ownership markers so application-disabled controls are not incorrectly re-enabled. Pollers pause when hidden when configured, and intersection observers support one-shot and repeat behavior. All timers, observers, and listeners require disposal.

## 10. Forms and Browser Form State

Server `LiveForm` provides initial data, rules, submit action name, set/get/reset/validate/toJSON, errors, touched, and dirty state. Browser `LiveFormController` provides registration, field allowlists, live/debounce/submit sync, server/client errors, pending sets, cancellation, canonical settlement, snapshots, and cleanup.

The current server form’s initial object is shallow-copied; do not claim complete nested dirty tracking without an application fix. Complete examples are in `07-forms` and `08-validation`.

## 11. Rooms, Signals, Broadcasts, and Presence

`LiveRoomPolicy` sanitizes room names and matches explicit patterns. Authorization callbacks receive the flattened context plus `room`, `params`, and `policy`. Tenant room decisions must compare pattern parameters against server-derived tenant identity. Presence is in-process in the room policy unless a distributed adapter is added.

Components may broadcast only selected fields through `broadcastFields`. Signals and browser events remain bounded data. See `10-rooms-and-broadcasts`.

## 12. State Persistence and Redis

Memory state is process-local. It supports revisioned writes, bounded history, compare-and-swap, lock serialization, destroy, and close. CAS conflict returns a structured object.

Redis state uses GET/SET/INCR/EVAL and a token lock. Test the real Redis client’s command shapes, timeouts, failover, and lock behavior before production. Room-scoped persistence automatically incorporates the resolved room into the key. See `11-memory-state` and `12-redis-state`.

## 13. Protocol, Delivery States, Scheduling, and Idempotency

Protocol v3 negotiates capabilities while retaining v1/v2 tuple compatibility. Operations carry stable identities and fingerprints. The ledger admits once, replays matching duplicates, and rejects operation-ID collisions.

Same-component work is serialized by scheduler key; independent keys may run concurrently within bounds. Delivery is at-least-once transport with canonical idempotent result semantics—not exactly-once execution. A timeout can be `outcomeUnknown`; query action status before replay. See `13-protocol` and `14-delivery-and-idempotency`.

## 14. Browser Control Plane and Canonical Transport

The Browser Control Plane composes lifecycle, capabilities, component scopes, ownership, patches, Reactive integration, commands, batching, streams, optimistic state, offline coordination, tabs, forms, uploads, and diagnostics. It sits above `LiveClientTransport`.

`LiveClientTransport` pools by normalized endpoint, namespace, and complete auth identity and delegates to RawSocketClient. Do not instantiate another browser WebSocket for Live. See `21-transport`.

## 15. Batching, Streaming, Optimistic, Offline, and Multi-Tab

Batching preserves individual operation identities and settles superseded work. Streams apply keyed operations to Live-owned roots. Optimistic updates require a rollback function and disappear from the manager after commit/rollback. Offline work is policy-controlled: reject, local-only, queue, optimistic, or optimistic-and-queue. Multi-tab claims reduce duplicate replay but do not replace server idempotency.

Examples 15–19 provide executable contracts.

## 16. Uploads and RawNode FS Integration

Live upload packets are control-plane metadata. File bytes travel through HTTP PUT/POST or direct storage upload, not ordinary Live action packets. The browser validates count, size, content type, and extensions before requesting an authenticated grant.

Production requires negotiate/finalize endpoints that enforce Auth, Access, tenant storage policy, destination allowlists, checksum/integrity, expiry, and cleanup through RawNode FS. See `20-uploads` and the enterprise attachment panel.

## 17. DOM Ownership, Patching, Transitions, and Reactive Integration

Ownership modes distinguish Live, Reactive, client, and hybrid regions. Parent patches treat nested Live and Reactive-owned roots as opaque keyed boundaries. The patch pipeline captures/restores focus, selection, dirty values, scroll, details state, and composition where supported, and coordinates directive disposal/rebinding and transitions.

RawNode Reactive supplies local signals/effects; it does not replace protected server state. See `23-reactive-integration`.

## 18. Full-Page Live and SDSPA Integration

A full-page route uses `Router.live()` with `page: true`; the server performs initial SSR through `LivePageRenderer`, the layout emits import maps and page config, and the page adapter boots Live.

With `sdspa: true`, SDSPA owns navigation, head, assets, history, scroll, and page modules. Live’s broad SPA click interception is disabled in that mode. Live scans the committed content after SDSPA lifecycle events. See `24-full-page` and `25-sdspa`.

## 19. Auth, Access, Session, and Multi-Tenancy

Trusted identity must originate from the server-side connection/session/auth path. Action middleware enforces authentication and calls the current Access contract `access.can(user, ability, subject, context)`.

Tenant identity is required before deriving room or persistence scope. Do not mutate class-wide static properties per tenant; use the instance room and room-scoped state. See `26-auth-and-access`, `27-tenancy`, and the enterprise workspace.

## 20. Cluster and Multi-Node Deployment

Current `LiveCluster` is a Redis Pub/Sub fanout bridge with node-origin suppression and bounded in-process seen-ID deduplication. It invokes `runtime.onClusterBroadcast(payload)` for peer broadcasts and releases its subscription on stop.

It is not yet proof of durable ordering, fencing, restart recovery, or exactly-once fanout. Those require Redis Streams or another durable transport, per-component sequencing, chaos tests, and deployment validation. See `28-cluster`.

## 21. Events, Metrics, Health, Internal Routes, and Diagnostics

The complete source-derived lifecycle inventory is in [EVENTS.md](./EVENTS.md). Server metrics and browser diagnostics are bounded. Health should distinguish HTTP readiness from Live protocol/router/state/cluster readiness. Internal routes must be disabled or protected in production. Events can record domain outcomes, but payloads must be tenant-scoped and redacted.

See `29-observability` and [PRODUCTION-OPERATIONS.md](./PRODUCTION-OPERATIONS.md).

## 22. Console Commands

The complete source-derived inventory is in [COMMANDS.md](./COMMANDS.md) and `30-console`. Finite commands must not start transports or background cluster loops. Use `node raw serve` as the only canonical network-starting command.

## 23. Testing and Real-Browser Validation

The package contains executable `node:test` assertions against copied canonical code. Tests cover exports, publication, signed Counter actions, lifecycle, actions, forms, validation, rooms, state, protocol, ledger, scheduler, batching, streams, optimistic/offline/tabs/uploads/transport/resume/Reactive integration, pages, SDSPA, policy, tenancy, cluster, observability, Console, and shutdown.

Node tests do not certify native browser APIs. Follow [BROWSER-VALIDATION.md](./BROWSER-VALIDATION.md) before a production claim.

## 24. Complete RawNode Live Workshop

`applications/live-workshop` and `examples/live/live-workshop` contain a Counter, Todo board, contact form, and room-persistent dashboard with browser events, stream keys, hybrid local state, full-page routes, SDSPA, environment defaults, and tests.

## 25. Complete Enterprise Operations Workspace

`applications/enterprise-workspace` and `examples/live/enterprise-workspace` contain tenant dashboard, incident board, support room, activity timeline, attachment finalization panel, admin diagnostics, fail-closed policy middleware, production config, environment contract, routes, views, browser module, and tests.

## 26. Production Deployment Guide

Use [PRODUCTION-OPERATIONS.md](./PRODUCTION-OPERATIONS.md). The minimum release gates are strong secrets, explicit actions, server-derived scope, deny-by-default rooms, bounded resources, verified asset graph, protected internal routes, tested Redis behavior, graceful shutdown, real-browser certification, and multi-node validation when clustering is enabled.

## 27. API-to-Example Index

See [API-TO-EXAMPLE-INDEX.md](./API-TO-EXAMPLE-INDEX.md) and [examples/live/README.md](../examples/live/README.md).

## 28. Validation Status and External Requirements

Package validation executes Node syntax, import resolution, import-map checks, asset publication checks, all example/application tests, manifest integrity, and benchmarks. See [VALIDATION-EVIDENCE.md](./VALIDATION-EVIDENCE.md) for executed counts and machine-readable report links. It does not claim real Redis, RawMongo, Auth/Session provider, browser matrix, accessibility, multi-hour soak, or multi-node production execution.

Examples explicitly label source verification, test verification, browser integration, external infrastructure, and real-browser requirements.

## 29. Final Usage Checklist

- [ ] Import current APIs only.
- [ ] Publish all browser modules and verify relative imports.
- [ ] Use one RawSocketClient-owned physical WebSocket.
- [ ] Set a strong Live secret or key ring.
- [ ] Enable explicit actions.
- [ ] Enforce Auth/Access/rate metadata through server middleware.
- [ ] Derive user and tenant scope on the server.
- [ ] Use deny-by-default production rooms.
- [ ] Bound packets, actions, HTML, queues, journals, streams, commands, and uploads.
- [ ] Treat `outcomeUnknown` honestly and reconcile status before replay.
- [ ] Keep Reactive local state separate from server authority.
- [ ] Preserve component/region ownership during patches.
- [ ] Let SDSPA own document navigation when enabled.
- [ ] Use HTTP/FS as the upload data plane.
- [ ] Test Redis failure and cluster teardown before enabling multi-node mode.
- [ ] Disable or protect internal routes.
- [ ] Run Node verification, real-browser matrix, accessibility, soak, and deployment tests.
- [ ] Start transports only through `node raw serve`.
- [ ] Verify idempotent graceful shutdown.
