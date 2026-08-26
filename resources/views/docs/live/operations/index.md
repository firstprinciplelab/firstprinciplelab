---
id: "live-operations"
title: "Production Checklist and Configuration Profiles"
description: "Operate Production Checklist and Configuration Profiles with deterministic diagnostics, bounded behavior, and release-safe controls."
book: "production-operations"
group: "operations-foundations"
status: "operational"
contentStatus: "published"
archetype: "operations"
since: "1.0.0"
chapter: 121
route: "/docs/1.x/live/operations"
lastVerified: "2026-08-11"
sourceRefs:
  - "config/live.js"
  - "src/live/src/LiveServiceProvider.js"
  - "src/live/src/server/LiveMetrics.js"
  - "src/live/src/console/LiveDoctorCommand.js"
  - "src/console/commands/LivePublishAssetsCommand.js"
---

# Production Checklist and Configuration Profiles

> **Production Operations · Operations Foundations · Operational**

Operate Production Checklist and Configuration Profiles with deterministic diagnostics, bounded behavior, and release-safe controls.

This chapter is an operations contract and should be validated in the target deployment environment.

## What this chapter establishes

- production checklist.
- compat enterprise production strict profiles.

## Runtime ownership

| Owner | Responsibility |
|---|---|
| **Application providers** | Configuration, boot, readiness, listener ownership, and graceful teardown. |
| **Operations tooling** | Health, metrics, logging, diagnostics, deployment, rollback, and certification. |
| **Infrastructure** | Redis, process manager, TLS, load balancing, and multi-node capacity validation. |

The ownership boundary is deliberate: Live must not create a second client router, Markdown parser, reactive graph, or physical WebSocket when the canonical owner already exists.

## Core contract

Production readiness is an evidence standard: deterministic configuration, verified assets, health, metrics, bounded logs, graceful drain, rollback, browser certification, memory soaking, and infrastructure failure drills. A source-level feature is not automatically production-proven.

## Implementation pattern

```dotenv
APP_ENV=production
NODE_ENV=production
LIVE_SECRET=<purpose-specific-high-entropy-secret>
LIVE_TRACE=false
SDSPA_PROFILE=production
LIVE_STUDIO_MANIFEST_REQUIRED=true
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
node raw live:doctor
```

```bash
node raw live:publish-assets --clean
```

```bash
node raw serve
```

For browser-facing behavior, repeat the scenario after several SDSPA navigations and confirm there is one page-module mount, one matching unmount, one Live transport owner, and no steadily growing listener or heap count.

## Implementation authority

This chapter is grounded in the following source surfaces:

- `config/live.js`
- `src/live/src/LiveServiceProvider.js`
- `src/live/src/server/LiveMetrics.js`
- `src/live/src/console/LiveDoctorCommand.js`
- `src/console/commands/LivePublishAssetsCommand.js`

## Prerequisites

- [Studio Metrics, Production Manifest Policy, and CI Integration](/docs/1.x/live/studio-governance/metrics-production-policy-ci)

## Related chapters

- [Studio Metrics, Production Manifest Policy, and CI Integration](/docs/1.x/live/studio-governance/metrics-production-policy-ci)
- [Environment Variables and Secret Requirements](/docs/1.x/live/operations/environment-secrets)

---

**Documentation status:** operational; authored for the RawNode Live production and enterprise documentation release. Deployment-specific certification remains required where stated.
