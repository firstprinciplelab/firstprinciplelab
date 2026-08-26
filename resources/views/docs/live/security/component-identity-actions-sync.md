---
id: "live-security-component-identity-actions-sync"
title: "Component Identity, Explicit Actions, and Sync Allowlists"
description: "Learn Component Identity, Explicit Actions, and Sync Allowlists within Security Foundations, including lifecycle, security, failure, and production behavior."
book: "security-enterprise"
group: "security-foundations"
status: "stable"
contentStatus: "published"
archetype: "guide"
since: "1.0.0"
chapter: 102
route: "/docs/1.x/live/security/component-identity-actions-sync"
lastVerified: "2026-08-11"
sourceRefs:
  - "src/live/src/security/checksum.js"
  - "src/live/src/security/payload.js"
  - "src/live/src/components/LiveProps.js"
  - "src/live/src/components/ActionPolicy.js"
  - "config/live.js"
---

# Component Identity, Explicit Actions, and Sync Allowlists

> **Security & Enterprise · Security Foundations · Stable**

Learn Component Identity, Explicit Actions, and Sync Allowlists within Security Foundations, including lifecycle, security, failure, and production behavior.

This chapter documents a stable application-facing contract.

## What this chapter establishes

- component identity.
- explicit actions.
- sync allowlists.

## Runtime ownership

| Owner | Responsibility |
|---|---|
| **RawNode Live** | Signed snapshots, explicit action exposure, bounded synchronization, tenant scope, and browser-command policy. |
| **RawNode Auth / Access / Session** | Identity, authentication, authorization, policies, and session ownership. |
| **Application code** | Domain-specific permission checks, rate policy, and sensitive-data classification. |

The ownership boundary is deliberate: Live must not create a second client router, Markdown parser, reactive graph, or physical WebSocket when the canonical owner already exists.

## Core contract

Typed props and signed snapshots are not substitutes for authorization. Production components should fail closed around identity, tenant resolution, action exposure, synchronized fields, room access, browser commands, uploads, and sensitive values. Purpose-separated secrets and bounded payloads are part of the runtime contract.

## Implementation pattern

```js
export default class AccountSettings extends LiveComponent {
  static explicitActions = true;
  static actions = { updateProfile: action() };
  static syncAllow = ['form.data.name', 'form.data.locale'];

  async updateProfile() {
    await this.authorize?.('profile.update');
    // Validate and persist only an explicit server-side projection.
  }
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

- Derive user and tenant identity on the server and fail closed when required security context is unresolved.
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

- `src/live/src/security/checksum.js`
- `src/live/src/security/payload.js`
- `src/live/src/components/LiveProps.js`
- `src/live/src/components/ActionPolicy.js`
- `config/live.js`

## Prerequisites

- [Security Model and Signed Snapshots](/docs/1.x/live/security)

## Related chapters

- [Security Model and Signed Snapshots](/docs/1.x/live/security)
- [Payload Limits and Prototype-Pollution Protection](/docs/1.x/live/security/payload-limits-prototype-protection)

---

**Documentation status:** stable; authored for the RawNode Live production and enterprise documentation release. Deployment-specific certification remains required where stated.
