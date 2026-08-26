---
id: "live-reactive-patterns-lifecycle-router-transport-kanban"
title: "Lifecycle Boundaries, Router and Transport Ownership, and Kanban Tutorial"
description: "Integrate Lifecycle Boundaries, Router and Transport Ownership, and Kanban Tutorial while preserving RawNode runtime ownership boundaries."
book: "reactive-integration"
group: "reactive-patterns"
status: "advanced"
contentStatus: "published"
archetype: "integration"
since: "1.0.0"
chapter: 70
route: "/docs/1.x/live/reactive-patterns/lifecycle-router-transport-kanban"
lastVerified: "2026-08-11"
sourceRefs:
  - "resources/assets/js/reactive/libs/cache-observer.js"
  - "resources/assets/js/reactive/libs/dom.js"
  - "resources/assets/js/reactive/libs/domx.js"
  - "resources/assets/js/live/reactive/LiveReactiveAdapter.js"
---

# Lifecycle Boundaries, Router and Transport Ownership, and Kanban Tutorial

> **Reactive Integration · Reactive Application Patterns · Advanced**

Integrate Lifecycle Boundaries, Router and Transport Ownership, and Kanban Tutorial while preserving RawNode runtime ownership boundaries.

This chapter documents an advanced supported capability; validate its operational requirements before production use.

## What this chapter establishes

- cleanup.
- avoid second router.
- avoid second transport.
- Kanban tutorial.

## Runtime ownership

| Owner | Responsibility |
|---|---|
| **RawNode Live** | Server truth and trusted application transitions. |
| **RawNode Reactive** | Local immediacy, computed state, effects, stores, and high-frequency interaction. |
| **DOM ownership contract** | Prevents Live and Reactive from mutating the same region without an explicit hybrid boundary. |

The ownership boundary is deliberate: Live must not create a second client router, Markdown parser, reactive graph, or physical WebSocket when the canonical owner already exists.

## Core contract

Use Reactive for immediacy and Live for truth. Local signals may drive tabs, dragging, animation, drafts, and derived presentation. Trusted mutations, authorization, persistence, and shared state remain server-owned Live operations.

## Implementation pattern

```js
import { signal, computed, effect } from '#reactivity';

const query = signal('');
const normalized = computed(() => query.value.trim().toLowerCase());

effect(() => {
  document.documentElement.dataset.searching = normalized.value ? 'true' : 'false';
});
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

- `resources/assets/js/reactive/libs/cache-observer.js`
- `resources/assets/js/reactive/libs/dom.js`
- `resources/assets/js/reactive/libs/domx.js`
- `resources/assets/js/live/reactive/LiveReactiveAdapter.js`

## Prerequisites

- [Animation, Dragging, and Offline Local State](/docs/1.x/live/reactive-patterns/animation-dragging-offline)

## Related chapters

- [Animation, Dragging, and Offline Local State](/docs/1.x/live/reactive-patterns/animation-dragging-offline)
- [Full-Page Live and Router.live](/docs/1.x/live/pages)

---

**Documentation status:** advanced; authored for the RawNode Live production and enterprise documentation release. Deployment-specific certification remains required where stated.
