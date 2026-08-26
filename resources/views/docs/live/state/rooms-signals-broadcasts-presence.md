---
id: "live-state-rooms-signals-broadcasts-presence"
title: "Rooms, Signals, Broadcasts, and Presence"
description: "Learn Rooms, Signals, Broadcasts, and Presence within State, Rooms & Realtime, including lifecycle, security, failure, and production behavior."
book: "state-realtime-cluster"
group: "state-realtime"
status: "advanced"
contentStatus: "published"
archetype: "guide"
since: "1.0.0"
chapter: 95
route: "/docs/1.x/live/state/rooms-signals-broadcasts-presence"
lastVerified: "2026-08-11"
sourceRefs:
  - "src/live/src/server/LiveStateStore.js"
  - "src/live/src/server/LiveRoomPolicy.js"
  - "src/live/src/server/LiveRuntime.js"
---

# Rooms, Signals, Broadcasts, and Presence

> **State & Clustering · State, Rooms & Realtime · Advanced**

Learn Rooms, Signals, Broadcasts, and Presence within State, Rooms & Realtime, including lifecycle, security, failure, and production behavior.

This chapter documents an advanced supported capability; validate its operational requirements before production use.

## What this chapter establishes

- rooms.
- signals.
- broadcasts.
- presence.

## Runtime ownership

| Owner | Responsibility |
|---|---|
| **Live runtime** | Component-state scope, rooms, broadcasts, and persistence policy. |
| **RawNode Redis** | Distributed state, pub/sub, streams, presence, and cross-process coordination where configured. |
| **Cluster layer** | Node identity, fanout, ordering boundaries, degraded behavior, and graceful shutdown. |

The ownership boundary is deliberate: Live must not create a second client router, Markdown parser, reactive graph, or physical WebSocket when the canonical owner already exists.

## Core contract

State scope must be explicit: component, connection, user, room, tenant, process, or distributed. Memory state and Redis-backed state have different durability and failure characteristics. Multi-node claims require fencing, ordering boundaries, degradation policy, and capacity evidence rather than being inferred from single-process tests.

## Implementation pattern

```js
export default class SharedDashboard extends LiveComponent {
  static shouldPersist = true;
  static persistScope = 'room';
  static persistKey = 'rawnode:live:dashboard';
  static persistFields = ['refreshes', 'activity'];
  static shouldBroadcast = true;
  static broadcastFields = ['refreshes', 'activity'];
}
```

The example is intentionally small. In production, add application-specific authorization, bounded validation, error mapping, metrics, and cleanup without transferring server authority to browser input.

## Execution flow

```text
server-rendered page or component
    ↓
browser enhancement and canonical transport
    ↓
explicit Live operation or SDSPA navigation
    ↓
server validation, authorization, state transition, and rendering
    ↓
bounded response, ownership-aware commit, lifecycle cleanup, and diagnostics
```

## Failure behavior

- Document whether behavior is single-process, same-process reconnect, multi-process, multi-node, or durable.
- Reject unknown or oversized input before it reaches component or DOM hot paths.
- Do not report a navigation or action as complete until its required lifecycle work has settled.
- Release component-owned listeners, observers, timers, abort controllers, and pending work during teardown.

A production implementation should expose structured errors and preserve the last valid UI state whenever a rejected operation does not include a safe replacement.

## Production checklist

- Confirm the public API or provider binding exists in the current source revision.
- Keep payload, state, HTML, list, listener, timer, and cache growth bounded.
- Redact secrets, credentials, cookies, tokens, protected props, and high-cardinality values from diagnostics.
- Test direct HTTP rendering, Live interaction, SDSPA navigation where applicable, reconnect, cancellation, and teardown.
- Record which claims are source-verified, test-verified, browser-verified, deployment-validated, or still pending.

## Verification

```bash
node raw serve
```

For browser-facing behavior, repeat the scenario after several SDSPA navigations and confirm there is one page-module mount, one matching unmount, one Live transport owner, and no steadily growing listener or heap count.

## Implementation authority

This chapter is grounded in the following source surfaces:

- `src/live/src/server/LiveStateStore.js`
- `src/live/src/server/LiveRoomPolicy.js`
- `src/live/src/server/LiveRuntime.js`

## Prerequisites

- [Connection, User, and Tenant State](/docs/1.x/live/state/connection-user-tenant)

## Related chapters

- [Connection, User, and Tenant State](/docs/1.x/live/state/connection-user-tenant)
- [Redis Fanout and Cluster Architecture](/docs/1.x/live/cluster)

---

**Documentation status:** advanced; authored for the RawNode Live production and enterprise documentation release. Deployment-specific certification remains required where stated.
