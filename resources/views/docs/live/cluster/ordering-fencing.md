---
id: "live-cluster-ordering-fencing"
title: "Ordering and Fencing"
description: "Operate Ordering and Fencing with deterministic diagnostics, bounded behavior, and release-safe controls."
book: "state-realtime-cluster"
group: "clustering"
status: "roadmap"
contentStatus: "published"
archetype: "operations"
since: "1.0.0"
chapter: 98
route: "/docs/1.x/live/cluster/ordering-fencing"
lastVerified: "2026-08-11"
sourceRefs:
  - "src/live/src/server/LiveCluster.js"
  - "src/foundation/providers/WebSocketServiceProvider.js"
  - "src/redis/client.js"
---

# Ordering and Fencing

> **State & Clustering · Clustering & Multi-Node Operation · Roadmap**

Operate Ordering and Fencing with deterministic diagnostics, bounded behavior, and release-safe controls.

This chapter records the intended contract. Do not use it as proof that the capability is complete.

## What this chapter establishes

- generation fencing.
- ordering.
- stale-node rejection.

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

- `src/live/src/server/LiveCluster.js`
- `src/foundation/providers/WebSocketServiceProvider.js`
- `src/redis/client.js`

## Prerequisites

- [Multi-Node Component Delivery](/docs/1.x/live/cluster/multi-node-delivery)

## Related chapters

- [Multi-Node Component Delivery](/docs/1.x/live/cluster/multi-node-delivery)
- [Durable Transport Status and Degraded Redis Behavior](/docs/1.x/live/cluster/durable-status-degraded-redis)

---

**Documentation status:** roadmap; authored for the RawNode Live production and enterprise documentation release. Deployment-specific certification remains required where stated.
