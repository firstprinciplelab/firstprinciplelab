---
id: "live-lifecycle-action-render-unmount-cleanup-errors-testing"
title: "Action, Teardown, Error, and Test Lifecycle"
description: "Learn Action, Teardown, Error, and Test Lifecycle within Lifecycle & Cleanup, including lifecycle, security, failure, and production behavior."
book: "components-lifecycle"
group: "lifecycle"
status: "advanced"
contentStatus: "published"
archetype: "guide"
since: "1.0.0"
chapter: 20
route: "/docs/1.x/live/lifecycle/action-render-unmount-cleanup-errors-testing"
lastVerified: "2026-08-11"
sourceRefs:
  - "src/live/src/components/LiveComponent.js"
  - "src/live/src/components/LiveComponentTreeRegistry.js"
  - "src/live/src/server/LiveRuntime.js"
---

# Action, Teardown, Error, and Test Lifecycle

> **Components & Lifecycle · Lifecycle & Cleanup · Advanced**

Learn Action, Teardown, Error, and Test Lifecycle within Lifecycle & Cleanup, including lifecycle, security, failure, and production behavior.

This chapter documents an advanced supported capability; validate its operational requirements before production use.

## What this chapter establishes

- beforeAction.
- afterAction.
- unmount.
- onDispose.
- dispose.
- destroy.
- exception behavior.
- component isolation tests.

## Runtime ownership

| Owner | Responsibility |
|---|---|
| **RawNode Live server** | Authoritative component state, actions, props, lifecycle, signed snapshots, and rendering decisions. |
| **RawNode View** | RNV or Markdown presentation and safe server-rendered HTML. |
| **RawSocketClient** | The single physical realtime connection used after progressive enhancement. |

The ownership boundary is deliberate: Live must not create a second client router, Markdown parser, reactive graph, or physical WebSocket when the canonical owner already exists.

## Core contract

A Live component is a long-lived, keyed server object with explicit state, rendering, action, and teardown phases. Lifecycle hooks are awaited by the runtime where they participate in a state transition. Component-owned timers, listeners, subscriptions, and other resources must be registered for deterministic cleanup.

## Implementation pattern

```js
export default class ProfilePanel extends LiveComponent {
  async mount(props = {}) {
    await super.mount({ ready: false, userId: String(props.userId || '') });
  }

  async beforeAction(context) { /* observe or authorize */ }
  async afterAction(context) { /* record successful transition */ }
  async rendering(context) { /* prepare derived render data */ }
  async unmount(context) { /* release component-owned resources */ }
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

- `src/live/src/components/LiveComponent.js`
- `src/live/src/components/LiveComponentTreeRegistry.js`
- `src/live/src/server/LiveRuntime.js`

## Prerequisites

- [Props and Render Lifecycle Hooks](/docs/1.x/live/lifecycle/hooks)

## Related chapters

- [Props and Render Lifecycle Hooks](/docs/1.x/live/lifecycle/hooks)
- [Explicit Actions](/docs/1.x/live/actions)

---

**Documentation status:** advanced; authored for the RawNode Live production and enterprise documentation release. Deployment-specific certification remains required where stated.
