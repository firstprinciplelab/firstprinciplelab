---
id: "live-start-requirements-service-providers"
title: "Requirements and Service Providers"
description: "Learn Requirements and Service Providers within Start Here, including lifecycle, security, failure, and production behavior."
book: "start-here"
group: "getting-started"
status: "stable"
contentStatus: "published"
archetype: "concept"
since: "1.0.0"
chapter: 4
route: "/docs/1.x/live/start/requirements-service-providers"
lastVerified: "2026-08-11"
sourceRefs:
  - "src/live/src/index.js"
  - "src/live/src/LiveServiceProvider.js"
  - "config/live.js"
---

# Requirements and Service Providers

> **Start Here · Start Here · Stable**

Learn Requirements and Service Providers within Start Here, including lifecycle, security, failure, and production behavior.

This chapter documents a stable application-facing contract.

## What this chapter establishes

- runtime requirements.
- LiveServiceProvider.
- ViewServiceProvider.
- WebSocket provider.
- SDSPA provider.

## Runtime ownership

| Owner | Responsibility |
|---|---|
| **RawNode Live server** | Authoritative component state, actions, props, lifecycle, signed snapshots, and rendering decisions. |
| **RawNode View** | RNV or Markdown presentation and safe server-rendered HTML. |
| **RawSocketClient** | The single physical realtime connection used after progressive enhancement. |

The ownership boundary is deliberate: Live must not create a second client router, Markdown parser, reactive graph, or physical WebSocket when the canonical owner already exists.

## Core contract

RawNode Live is a server-authoritative UI runtime. A component owns trusted state and actions on the server, while the browser progressively enhances the server-rendered result through the canonical Live protocol. The application should remain understandable as ordinary server code before browser optimizations are introduced.

## Implementation pattern

```js
import {
  LiveComponent,
  action,
  form,
  prop,
} from 'rawnode/live';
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

- `src/live/src/index.js`
- `src/live/src/LiveServiceProvider.js`
- `config/live.js`

## Prerequisites

- [Runtime Ownership](/docs/1.x/live/start/runtime-ownership)

## Related chapters

- [Runtime Ownership](/docs/1.x/live/start/runtime-ownership)
- [Installation and Browser Asset Publication](/docs/1.x/live/start/installation-assets)

---

**Documentation status:** stable; authored for the RawNode Live production and enterprise documentation release. Deployment-specific certification remains required where stated.
