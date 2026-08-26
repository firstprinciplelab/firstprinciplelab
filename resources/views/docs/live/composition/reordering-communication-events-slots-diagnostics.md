---
id: "live-composition-reordering-communication-events-slots-diagnostics"
title: "Reordering, Communication, Events, Slots, and Tree Diagnostics"
description: "Learn Reordering, Communication, Events, Slots, and Tree Diagnostics within Tree Composition & Communication, including lifecycle, security, failure, and production behavior."
book: "component-trees"
group: "tree-composition"
status: "experimental"
contentStatus: "published"
archetype: "guide"
since: "1.0.0"
chapter: 40
route: "/docs/1.x/live/composition/reordering-communication-events-slots-diagnostics"
lastVerified: "2026-08-11"
sourceRefs:
  - "src/live/src/components/LiveComponentTreeRegistry.js"
  - "src/live/src/components/LiveProps.js"
  - "src/live/src/components/LiveComponent.js"
  - "resources/assets/js/live/ownership/LiveComponentGraph.js"
---

# Reordering, Communication, Events, Slots, and Tree Diagnostics

> **Component Trees · Tree Composition & Communication · Experimental**

Learn Reordering, Communication, Events, Slots, and Tree Diagnostics within Tree Composition & Communication, including lifecycle, security, failure, and production behavior.

This capability is implemented but should be treated as evolving until the documented certification gates pass.

## What this chapter establishes

- repeated children.
- tree reordering.
- component communication.
- component events.
- slots status.
- tree diagnostics.

## Runtime ownership

| Owner | Responsibility |
|---|---|
| **RawNode Live server** | Authoritative component state, actions, props, lifecycle, signed snapshots, and rendering decisions. |
| **RawNode View** | RNV or Markdown presentation and safe server-rendered HTML. |
| **RawSocketClient** | The single physical realtime connection used after progressive enhancement. |

The ownership boundary is deliberate: Live must not create a second client router, Markdown parser, reactive graph, or physical WebSocket when the canonical owner already exists.

## Core contract

Nested components are reconciled by stable component identity and key. Parent prop updates should preserve child-local state when identity remains stable. Key changes represent replacement, and removal must trigger recursive teardown exactly once.

## Implementation pattern

```js
import { LiveComponent, action, prop } from '#live';

export default class ChildPanel extends LiveComponent {
  static key = 'child-panel';
  static explicitActions = true;
  static actions = { incrementLocal: action() };
  static props = {
    message: prop('string').required().maxBytes(512),
    accent: prop('string').default('indigo'),
  };

  async mount() { await super.mount({ localClicks: 0, propUpdates: 0 }); }
  async propsUpdated(changes = []) { this.state.propUpdates += changes.length > 0 ? 1 : 0; }
  incrementLocal() { this.state.localClicks += 1; }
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

- `src/live/src/components/LiveComponentTreeRegistry.js`
- `src/live/src/components/LiveProps.js`
- `src/live/src/components/LiveComponent.js`
- `resources/assets/js/live/ownership/LiveComponentGraph.js`

## Prerequisites

- [Child Actions, Replacement, Removal, and Disposal](/docs/1.x/live/composition/child-actions-replacement-disposal)

## Related chapters

- [Child Actions, Replacement, Removal, and Disposal](/docs/1.x/live/composition/child-actions-replacement-disposal)
- [Live Rendering Overview](/docs/1.x/live/views)

---

**Documentation status:** experimental; authored for the RawNode Live production and enterprise documentation release. Deployment-specific certification remains required where stated.
