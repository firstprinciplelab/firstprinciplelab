---
id: "live-sdspa-build-mismatch-navigation-tutorial"
title: "Build Mismatch Recovery, Live After Navigation, and Full-Page Tutorial"
description: "Integrate Build Mismatch Recovery, Live After Navigation, and Full-Page Tutorial while preserving RawNode runtime ownership boundaries."
book: "full-page-sdspa"
group: "sdspa-integration"
status: "advanced"
contentStatus: "published"
archetype: "integration"
since: "1.0.0"
chapter: 80
route: "/docs/1.x/live/sdspa/build-mismatch-navigation-tutorial"
lastVerified: "2026-08-11"
sourceRefs:
  - "resources/assets/js/rawnode-sdspa.js"
  - "src/foundation/providers/SdspaServiceProvider.js"
  - "config/sdspa.js"
  - "resources/assets/js/rawnode-live-page.js"
---

# Build Mismatch Recovery, Live After Navigation, and Full-Page Tutorial

> **Full-Page Live & SDSPA · SDSPA Integration · Advanced**

Integrate Build Mismatch Recovery, Live After Navigation, and Full-Page Tutorial while preserving RawNode runtime ownership boundaries.

This chapter documents an advanced supported capability; validate its operational requirements before production use.

## What this chapter establishes

- build mismatch.
- Live discovery after navigation.
- full-page SDSPA tutorial.

## Runtime ownership

| Owner | Responsibility |
|---|---|
| **RawNode View** | Complete semantic HTML on the first HTTP response. |
| **RawNode SDSPA** | HTTP navigation, history, head reconciliation, assets, scroll, focus, and page modules. |
| **RawNode Live** | Interactive server-authoritative components inside the page. |
| **RawSocketClient** | One physical realtime transport. |

The ownership boundary is deliberate: Live must not create a second client router, Markdown parser, reactive graph, or physical WebSocket when the canonical owner already exists.

## Core contract

A direct request must return complete semantic HTML. Subsequent same-origin navigation is performed through HTTP by SDSPA, which owns page assets, history, head reconciliation, focus, scroll, and page modules. Live discovers and activates interactive component roots after the page commit; it does not replace SDSPA with a second client router.

## Implementation pattern

```js
Router.live('/projects/:project', ProjectDashboard, {
  name: 'projects.show',
  page: true,
  sdspa: true,
  layout: 'layouts.live.app',
  target: '#app',
  layoutTarget: '#rn-layout',
  pageModules: ['/assets/js/projects/index.js'],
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

- A required asset or page-module failure must prevent a false-ready SDSPA state and use a deliberate recovery path.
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
curl -i http://127.0.0.1:3000/docs/1.x/live/sdspa/build-mismatch-navigation-tutorial
```

```bash
curl -i -H "X-RawNode-SDSPA: 1" http://127.0.0.1:3000/docs/1.x/live/sdspa/build-mismatch-navigation-tutorial
```

For browser-facing behavior, repeat the scenario after several SDSPA navigations and confirm there is one page-module mount, one matching unmount, one Live transport owner, and no steadily growing listener or heap count.

## Implementation authority

This chapter is grounded in the following source surfaces:

- `resources/assets/js/rawnode-sdspa.js`
- `src/foundation/providers/SdspaServiceProvider.js`
- `config/sdspa.js`
- `resources/assets/js/rawnode-live-page.js`

## Prerequisites

- [Scroll, Focus, and Accessibility](/docs/1.x/live/sdspa/scroll-focus-accessibility)

## Related chapters

- [Scroll, Focus, and Accessibility](/docs/1.x/live/sdspa/scroll-focus-accessibility)
- [Protocol Architecture and Negotiation](/docs/1.x/live/protocol)

---

**Documentation status:** advanced; authored for the RawNode Live production and enterprise documentation release. Deployment-specific certification remains required where stated.
