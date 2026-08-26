---
id: "live-views"
title: "Live Rendering Overview"
description: "Learn Live Rendering Overview within Live View Foundations, including lifecycle, security, failure, and production behavior."
book: "views-rendering"
group: "view-foundations"
status: "stable"
contentStatus: "published"
archetype: "guide"
since: "1.0.0"
chapter: 41
route: "/docs/1.x/live/views"
lastVerified: "2026-08-11"
sourceRefs:
  - "src/live/src/views/LiveViewRenderer.js"
  - "src/live/src/views/LiveViewDescriptor.js"
  - "src/live/src/views/adapters/RnvLiveViewAdapter.js"
  - "src/live/src/components/LiveComponent.js"
---

# Live Rendering Overview

> **Views & Rendering · Live View Foundations · Stable**

Learn Live Rendering Overview within Live View Foundations, including lifecycle, security, failure, and production behavior.

This chapter documents a stable application-facing contract.

## What this chapter establishes

- Live rendering pipeline.
- View integration.

## Runtime ownership

| Owner | Responsibility |
|---|---|
| **RawNode View** | Canonical RNV, Markdown, docs rendering, layouts, front matter, import maps, and presentation security. |
| **RawNode Live** | Supplies component state and props, rerenders after actions, and preserves signed component identity. |
| **RawNode SDSPA** | Owns page-level navigation and page-module lifecycle when the view is used as a full page. |

The ownership boundary is deliberate: Live must not create a second client router, Markdown parser, reactive graph, or physical WebSocket when the canonical owner already exists.

## Core contract

RawNode View remains the canonical renderer. Live selects the view format, supplies a bounded component projection, and rerenders after trusted state transitions. Markdown parsing, front matter, layout composition, caching, and safe HTML remain View responsibilities rather than being duplicated inside Live.

## Implementation pattern

```js
export default class DocumentationSearch extends LiveComponent {
  static view = {
    name: 'docs.live.search',
    format: 'docs',
    trust: 'application',
    options: {
      toc: true,
      components: true,
      pageModules: ['/assets/js/docs/index.js'],
      sdspaRegions: ['#layout-menu'],
    },
  };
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

- `src/live/src/views/LiveViewRenderer.js`
- `src/live/src/views/LiveViewDescriptor.js`
- `src/live/src/views/adapters/RnvLiveViewAdapter.js`
- `src/live/src/components/LiveComponent.js`

## Prerequisites

- [Reordering, Communication, Events, Slots, and Tree Diagnostics](/docs/1.x/live/composition/reordering-communication-events-slots-diagnostics)

## Related chapters

- [Reordering, Communication, Events, Slots, and Tree Diagnostics](/docs/1.x/live/composition/reordering-communication-events-slots-diagnostics)
- [RNV Views](/docs/1.x/live/views/rnv)

---

**Documentation status:** stable; authored for the RawNode Live production and enterprise documentation release. Deployment-specific certification remains required where stated.
