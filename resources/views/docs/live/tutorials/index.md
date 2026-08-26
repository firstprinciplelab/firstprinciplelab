---
id: "live-tutorials"
title: "Counter Tutorial"
description: "Counter Tutorial end to end through supported, production-aware RawNode Live contracts."
book: "tutorials-cookbook"
group: "essential-tutorials"
status: "stable"
contentStatus: "published"
archetype: "tutorial"
since: "1.0.0"
chapter: 131
route: "/docs/1.x/live/tutorials"
lastVerified: "2026-08-11"
sourceRefs:
  - "examples/components/Counter.js"
  - "tests/live/runtime.test.js"
---

# Counter Tutorial

> **Tutorials & Cookbook · Essential Tutorials · Stable**

Counter Tutorial end to end through supported, production-aware RawNode Live contracts.

This chapter documents a stable application-facing contract.

## What this chapter establishes

- Counter end-to-end.

## Runtime ownership

| Owner | Responsibility |
|---|---|
| **Tutorial application** | Combines only canonical RawNode services and public contracts. |
| **RawNode Live** | Owns authoritative UI state and actions. |
| **Supporting modules** | View, Reactive, SDSPA, RawMongo, Redis, Validator, Auth, Access, Session, Events, and FS are integrated only where needed. |

The ownership boundary is deliberate: Live must not create a second client router, Markdown parser, reactive graph, or physical WebSocket when the canonical owner already exists.

## Core contract

The cookbook favors complete evolving applications over unrelated fragments. Each tutorial states ownership, prerequisites, failure behavior, cleanup, security, verification commands, and production considerations so the example can be transferred to a real system without hidden plumbing.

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

- `examples/components/Counter.js`
- `tests/live/runtime.test.js`

## Prerequisites

- [Rolling Deployment and Rollback](/docs/1.x/live/reliability/rolling-deployment-rollback)

## Related chapters

- [Rolling Deployment and Rollback](/docs/1.x/live/reliability/rolling-deployment-rollback)
- [Todo List Tutorial](/docs/1.x/live/tutorials/todo-list)

---

**Documentation status:** stable; authored for the RawNode Live production and enterprise documentation release. Deployment-specific certification remains required where stated.
