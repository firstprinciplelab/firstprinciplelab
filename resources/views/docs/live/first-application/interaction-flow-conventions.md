---
id: "live-first-application-interaction-flow-conventions"
title: "What Happens When You Click"
description: "What Happens When You Click end to end through supported, production-aware RawNode Live contracts."
book: "start-here"
group: "first-application"
status: "stable"
contentStatus: "published"
archetype: "tutorial"
since: "1.0.0"
chapter: 10
route: "/docs/1.x/live/first-application/interaction-flow-conventions"
lastVerified: "2026-08-11"
sourceRefs:
  - "src/live/src/components/LiveComponent.js"
  - "src/live/src/server/LiveRuntime.js"
  - "src/live/src/pages/LivePageRenderer.js"
  - "resources/assets/js/live.js"
---

# What Happens When You Click

> **Start Here · First Live Application · Stable**

What Happens When You Click end to end through supported, production-aware RawNode Live contracts.

This chapter documents a stable application-facing contract.

## What this chapter establishes

- click execution flow.
- project conventions.
- development diagnostics.
- next steps.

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
'use strict';

import { LiveComponent, action } from '#live';

export default class Counter extends LiveComponent {
  static key = 'docs-counter';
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
- `src/live/src/server/LiveRuntime.js`
- `src/live/src/pages/LivePageRenderer.js`
- `resources/assets/js/live.js`

## Prerequisites

- [Run and Verify the Component](/docs/1.x/live/first-application/run-and-verify)

## Related chapters

- [Run and Verify the Component](/docs/1.x/live/first-application/run-and-verify)
- [LiveComponent](/docs/1.x/live/components)

---

**Documentation status:** stable; authored for the RawNode Live production and enterprise documentation release. Deployment-specific certification remains required where stated.
