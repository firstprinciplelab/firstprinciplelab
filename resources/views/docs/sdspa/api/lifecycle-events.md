---
title: RawNode SDSPA API Reference — Lifecycle Events
description: Canonical browser lifecycle events.
docPath: sdspa/api/lifecycle-events
docsSection: sdspa-api
tocDepth: 4
group: configuration-protocol
keywords: api, lifecycle events
---

# Lifecycle Events

This reference documents the current source contract for **Lifecycle Events**.

## Events
| Event | Phase |
| --- | --- |
| `sdspa:navigation:before` | Canonical SDSPA lifecycle event |
| `sdspa:navigation:started` | Canonical SDSPA lifecycle event |
| `sdspa:navigation:fetched` | Canonical SDSPA lifecycle event |
| `sdspa:navigation:validated` | Canonical SDSPA lifecycle event |
| `sdspa:assets:prepared` | Canonical SDSPA lifecycle event |
| `sdspa:page:leaving` | Canonical SDSPA lifecycle event |
| `sdspa:dom:committed` | Canonical SDSPA lifecycle event |
| `sdspa:page:activating` | Canonical SDSPA lifecycle event |
| `sdspa:navigation:ready` | Canonical SDSPA lifecycle event |
| `sdspa:navigation:cancelled` | Canonical SDSPA lifecycle event |
| `sdspa:navigation:error` | Canonical SDSPA lifecycle event |
| `sdspa:navigation:prefetched` | Canonical SDSPA lifecycle event |

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [Request and Response Headers](/docs/1.x/sdspa/api/headers)
- [Navigation States](/docs/1.x/sdspa/api/navigation-states)
- [Error Classes and Codes](/docs/1.x/sdspa/api/errors)
- [Browser Runtime API](/docs/1.x/sdspa/api/browser-runtime)
