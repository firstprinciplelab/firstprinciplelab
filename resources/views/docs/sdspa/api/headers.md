---
title: RawNode SDSPA API Reference — Request and Response Headers
description: Canonical SDSPA headers.
docPath: sdspa/api/headers
docsSection: sdspa-api
tocDepth: 4
group: configuration-protocol
keywords: api, request and response headers
---

# Request and Response Headers

This reference documents the current source contract for **Request and Response Headers**.

## Response/request headers
| Constant | Wire name |
| --- | --- |
| ENABLED | X-RawNode-SDSPA |
| ACCEPTED | X-RawNode-SDSPA-Accepted |
| VERSION | X-RawNode-SDSPA-Version |
| NAVIGATION_ID | X-RawNode-SDSPA-Navigation |
| TARGET | X-RawNode-SDSPA-Target |
| LAYOUT_TARGET | X-RawNode-SDSPA-Layout-Target |
| LAYOUT | X-RawNode-SDSPA-Layout |
| LAYOUT_BUILD | X-RawNode-SDSPA-Layout-Build |
| IMPORT_MAP | X-RawNode-SDSPA-Import-Map |
| BUILD | X-RawNode-SDSPA-Build |
| COMPONENT | X-RawNode-SDSPA-Component |
| PAGE_MODULES | X-RawNode-SDSPA-Page-Modules |
| ASSETS | X-RawNode-SDSPA-Assets |
| REGIONS | X-RawNode-SDSPA-Regions |
| MORPH | X-RawNode-SDSPA-Morph |
| PRESERVE_SCROLL | X-RawNode-SDSPA-Preserve-Scroll |
| TITLE | X-RawNode-SDSPA-Title |
| TITLE_STRATEGY | X-RawNode-SDSPA-Title-Strategy |
| URL | X-RawNode-SDSPA-URL |
| TRACE | X-RawNode-SDSPA-Trace |
| CACHE | X-RawNode-SDSPA-Cache |
| RESPONSE | X-RawNode-SDSPA-Response |
| ERROR | X-RawNode-SDSPA-Error |

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [Environment Variables](/docs/1.x/sdspa/api/environment)
- [Protocol Versions and Media Types](/docs/1.x/sdspa/api/protocol)
- [Navigation States](/docs/1.x/sdspa/api/navigation-states)
- [Lifecycle Events](/docs/1.x/sdspa/api/lifecycle-events)
