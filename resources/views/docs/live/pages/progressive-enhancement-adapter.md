---
id: "live-pages-progressive-enhancement-adapter"
title: "Progressive Enhancement and the Live Page Adapter"
description: "Learn Progressive Enhancement and the Live Page Adapter within Full-Page Live, including lifecycle, security, failure, and production behavior."
book: "full-page-sdspa"
group: "full-page-live"
status: "advanced"
contentStatus: "published"
archetype: "guide"
since: "1.0.0"
chapter: 74
route: "/docs/1.x/live/pages/progressive-enhancement-adapter"
lastVerified: "2026-08-11"
sourceRefs:
  - "src/live/src/pages/LivePageRenderer.js"
  - "resources/assets/js/rawnode-live-page.js"
  - "src/live/src/server/LiveRuntime.js"
---

# Progressive Enhancement and the Live Page Adapter

> **Full-Page Live & SDSPA · Full-Page Live · Advanced**

Learn Progressive Enhancement and the Live Page Adapter within Full-Page Live, including lifecycle, security, failure, and production behavior.

This chapter documents an advanced supported capability; validate its operational requirements before production use.

## What this chapter establishes

- rawnode-live-page.
- boot configuration.
- post-update lifecycle.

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
curl -i http://127.0.0.1:3000/docs/1.x/live/pages/progressive-enhancement-adapter
```

```bash
curl -i -H "X-RawNode-SDSPA: 1" http://127.0.0.1:3000/docs/1.x/live/pages/progressive-enhancement-adapter
```

For browser-facing behavior, repeat the scenario after several SDSPA navigations and confirm there is one page-module mount, one matching unmount, one Live transport owner, and no steadily growing listener or heap count.

## Implementation authority

This chapter is grounded in the following source surfaces:

- `src/live/src/pages/LivePageRenderer.js`
- `resources/assets/js/rawnode-live-page.js`
- `src/live/src/server/LiveRuntime.js`

## Prerequisites

- [Layouts and Initial Server Rendering](/docs/1.x/live/pages/layouts-initial-rendering)

## Related chapters

- [Layouts and Initial Server Rendering](/docs/1.x/live/pages/layouts-initial-rendering)
- [Redirects, Errors, and Direct Deep Links](/docs/1.x/live/pages/errors-redirects-deep-links)

---

**Documentation status:** advanced; authored for the RawNode Live production and enterprise documentation release. Deployment-specific certification remains required where stated.
