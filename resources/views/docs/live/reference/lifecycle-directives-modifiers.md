---
id: "live-reference-lifecycle-directives-modifiers"
title: "Lifecycle, Directives, and Modifiers Reference"
description: "Reference the public contracts, signatures, configuration, and compatibility behavior for Lifecycle, Directives, and Modifiers Reference."
book: "reference-internals"
group: "reference"
status: "stable"
contentStatus: "published"
archetype: "reference"
since: "1.0.0"
chapter: 144
route: "/docs/1.x/live/reference/lifecycle-directives-modifiers"
lastVerified: "2026-08-11"
sourceRefs:
  - "src/live/src/index.js"
  - "resources/assets/js/live/browser/index.js"
  - "package.json"
  - "types/live/index.d.ts"
---

# Lifecycle, Directives, and Modifiers Reference

> **Reference & Internals · Public Reference · Stable**

Reference the public contracts, signatures, configuration, and compatibility behavior for Lifecycle, Directives, and Modifiers Reference.

This chapter documents a stable application-facing contract.

## What this chapter establishes

- lifecycle hooks.
- rn directives.
- modifiers.

## Runtime ownership

| Owner | Responsibility |
|---|---|
| **Reference surface** | Records the exact public or operational contract named by this chapter. |
| **Implementation sources** | The source files listed below remain the authority when documentation and code disagree. |
| **Compatibility policy** | Stable, compatibility, experimental, internal, and roadmap surfaces are labeled separately. |

The ownership boundary is deliberate: Live must not create a second client router, Markdown parser, reactive graph, or physical WebSocket when the canonical owner already exists.

## Core contract

Reference pages describe exact contracts and classify them as stable, advanced, compatibility, operational, experimental, internal, or roadmap. Internal implementation details must not be presented as public application APIs unless an exported or provider-bound contract supports that claim.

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
- `resources/assets/js/live/browser/index.js`
- `package.json`
- `types/live/index.d.ts`

## Prerequisites

- [Package Exports, Service Bindings, and Application Helpers](/docs/1.x/live/reference/package-exports-services-helpers)

## Related chapters

- [Package Exports, Service Bindings, and Application Helpers](/docs/1.x/live/reference/package-exports-services-helpers)
- [Views, Typed Props, and Action Definitions Reference](/docs/1.x/live/reference/views-props-actions)

---

**Documentation status:** stable; authored for the RawNode Live production and enterprise documentation release. Deployment-specific certification remains required where stated.
