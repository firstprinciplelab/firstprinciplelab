---
title: RawNode SDSPA API Reference — Protocol Versions and Media Types
description: Protocol versions, media types, and compatibility.
docPath: sdspa/api/protocol
docsSection: sdspa-api
tocDepth: 4
group: configuration-protocol
keywords: api, protocol versions and media types
---

# Protocol Versions and Media Types

This reference documents the current source contract for **Protocol Versions and Media Types**.

## Versions and media types
| Item | Value |
| --- | --- |
| Canonical version | 3 |
| Minimum/supported compatibility version | 2 |
| JSON media type | `application/vnd.rawnode.sdspa+json` |
| HTML media type | `text/vnd.rawnode.sdspa+html` |

## Request aliases
- `X-RawNode-SDSPA`
- `X-RawNode-SPA`
- `X-RawPress-SPA`
- `X-RN-SDSPA`
- `__rawnode_sdspa`
- `__rawnode_spa`
- `__rn_sdspa`
- `__raw_spa_mode`

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [Configuration Reference](/docs/1.x/sdspa/api/configuration)
- [Environment Variables](/docs/1.x/sdspa/api/environment)
- [Request and Response Headers](/docs/1.x/sdspa/api/headers)
- [Navigation States](/docs/1.x/sdspa/api/navigation-states)
