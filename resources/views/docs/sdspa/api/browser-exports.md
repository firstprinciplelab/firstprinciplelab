---
title: RawNode SDSPA API Reference — Browser Package Exports
description: Browser runtime exports and globals.
docPath: sdspa/api/browser-exports
docsSection: sdspa-api
tocDepth: 4
group: server-browser
keywords: api, browser package exports
---

# Browser Package Exports

This reference documents the current source contract for **Browser Package Exports**.

## Primary exports
| Symbol | Role |
| --- | --- |
| `bootSdspa` | Browser SDSPA export |
| `startSdspa` | Browser SDSPA export |
| `getSdspa` | Browser SDSPA export |
| `navigate` | Browser SDSPA export |
| `prefetch` | Browser SDSPA export |
| `stopSdspa` | Browser SDSPA export |
| `status` | Browser SDSPA export |
| `SdspaClient` | Browser SDSPA export |
| `ResponseParser` | Browser SDSPA export |
| `AssetRuntime` | Browser SDSPA export |
| `IntegrationManager` | Browser SDSPA export |
| `DomCommitter` | Browser SDSPA export |
| `HeadManager` | Browser SDSPA export |
| `FocusScrollManager` | Browser SDSPA export |
| `HistoryState` | Browser SDSPA export |
| `NavigationStateMachine` | Browser SDSPA export |
| `PageCache` | Browser SDSPA export |
| `PrefetchManager` | Browser SDSPA export |
| `EventBus` | Browser SDSPA export |

```js
import {
  bootSdspa,
  navigate,
  prefetch,
  status,
} from '#sdspa';

await bootSdspa();
await prefetch('/reports');
await navigate('/reports');
console.log(status());
```

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [API Reference](/docs/1.x/sdspa/api)
- [Server Package Exports](/docs/1.x/sdspa/api/server-exports)
- [Router APIs](/docs/1.x/sdspa/api/router)
- [Response APIs](/docs/1.x/sdspa/api/response)
