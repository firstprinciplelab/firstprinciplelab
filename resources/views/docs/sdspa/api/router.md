---
title: RawNode SDSPA API Reference — Router APIs
description: Router.sdspa(), Router.spa(), and related route surfaces.
docPath: sdspa/api/router
docsSection: sdspa-api
tocDepth: 4
group: server-browser
keywords: api, router apis
---

# Router APIs

This reference documents the current source contract for **Router APIs**.

## SDSPA route helpers
| Method | Meaning |
| --- | --- |
| `Router.app()` | Underlying implementation; may collide with Facade accessor in route files |
| `Router.sdspa()` | Canonical explicit alias |
| `Router.spa()` | Short alias |
| `Router.markdownSpa()` | Forces `format: markdown` |
| `Router.docsSpa()` | Forces `format: docs` |
| `Router.liveSpa()` | Live component inside an SDSPA shell |

```js
import { Router } from '#Router';

Router
  .sdspa('/about', 'pages.about', {
    title: 'About RawNode',
    layout: 'layouts.app',
    target: '#app',
    layoutTarget: '#rn-layout',
  })
  .name('about');
```

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [Server Package Exports](/docs/1.x/sdspa/api/server-exports)
- [Browser Package Exports](/docs/1.x/sdspa/api/browser-exports)
- [Response APIs](/docs/1.x/sdspa/api/response)
- [SdspaApplicationDefinition](/docs/1.x/sdspa/api/application-definition)
