---
id: "live-cluster-durable-status-degraded-redis"
title: "Durable Transport Status and Degraded Redis Behavior"
description: "Operate Durable Transport Status and Degraded Redis Behavior with deterministic diagnostics, bounded behavior, and release-safe controls."
book: "state-realtime-cluster"
group: "clustering"
status: "experimental"
contentStatus: "published"
archetype: "operations"
since: "1.0.0"
chapter: 99
route: "/docs/1.x/live/cluster/durable-status-degraded-redis"
lastVerified: "2026-08-11"
sourceRefs:
  - "src/live/src/server/LiveCluster.js"
  - "src/foundation/providers/WebSocketServiceProvider.js"
  - "src/redis/client.js"
---

# Durable Transport Status and Degraded Redis Behavior

> **State & Clustering · Clustering & Multi-Node Operation · Experimental**

Operate Durable Transport Status and Degraded Redis Behavior with deterministic diagnostics, bounded behavior, and release-safe controls.

This capability is implemented but should be treated as evolving until the documented certification gates pass.

## What this chapter establishes

- durable status.
- degraded Redis.
- fallback boundaries.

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

- [Ordering and Fencing](/docs/1.x/live/cluster/ordering-fencing)

## Related chapters

- [Ordering and Fencing](/docs/1.x/live/cluster/ordering-fencing)
- [Graceful Cluster Shutdown, Capacity Planning, and Multi-Node Validation](/docs/1.x/live/cluster/shutdown-capacity-validation)

---

**Documentation status:** experimental; authored for the RawNode Live production and enterprise documentation release. Deployment-specific certification remains required where stated.
