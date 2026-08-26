---
title: RawNode SDSPA API Reference — Browser Runtime API
description: boot, navigate, prefetch, stop, and status APIs.
docPath: sdspa/api/browser-runtime
docsSection: sdspa-api
tocDepth: 4
group: server-browser
keywords: api, browser runtime api
---

# Browser Runtime API

This reference documents the current source contract for **Browser Runtime API**.

## `SdspaClient` public methods
| Method | Purpose |
| --- | --- |
| `start()` | Public client operation |
| `destroy()` | Public client operation |
| `navigate()` | Public client operation |
| `prefetch()` | Public client operation |
| `prefetchUrl()` | Public client operation |
| `prefetchPage()` | Public client operation |
| `prefetchResource()` | Public client operation |
| `reload()` | Public client operation |
| `back()` | Public client operation |
| `forward()` | Public client operation |
| `stop()` | Public client operation |
| `clearCache()` | Public client operation |
| `on()` | Public client operation |
| `snapshot()` | Public client operation |
| `trace()` | Public client operation |
| `status()` | Public client operation |

## Browser globals
- `RawNode.sdspa`
- `rawnode.sdspa`
- `RawNodeSdspa`
- `rawnodeSdspa`
- `__RAWNODE_SDSPA_OWNER__ = "rawnode"`

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [Lifecycle Events](/docs/1.x/sdspa/api/lifecycle-events)
- [Error Classes and Codes](/docs/1.x/sdspa/api/errors)
- [Studio Commands](/docs/1.x/sdspa/api/studio-commands)
- [Generator Options](/docs/1.x/sdspa/api/generator-options)
