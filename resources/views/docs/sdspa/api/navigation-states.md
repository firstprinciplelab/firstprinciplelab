---
title: RawNode SDSPA API Reference — Navigation States
description: Canonical client navigation states.
docPath: sdspa/api/navigation-states
docsSection: sdspa-api
tocDepth: 4
group: configuration-protocol
keywords: api, navigation states
---

# Navigation States

This reference documents the current source contract for **Navigation States**.

## States
| State | Meaning |
| --- | --- |
| `idle` | Canonical navigation phase |
| `intercepted` | Canonical navigation phase |
| `fetching` | Canonical navigation phase |
| `validated` | Canonical navigation phase |
| `preparing` | Canonical navigation phase |
| `leaving` | Canonical navigation phase |
| `committing` | Canonical navigation phase |
| `activating` | Canonical navigation phase |
| `ready` | Canonical navigation phase |
| `failed` | Canonical navigation phase |
| `cancelled` | Canonical navigation phase |

```text
idle → intercepted → fetching → validated → preparing → leaving → committing → activating → ready
```

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [Protocol Versions and Media Types](/docs/1.x/sdspa/api/protocol)
- [Request and Response Headers](/docs/1.x/sdspa/api/headers)
- [Lifecycle Events](/docs/1.x/sdspa/api/lifecycle-events)
- [Error Classes and Codes](/docs/1.x/sdspa/api/errors)
