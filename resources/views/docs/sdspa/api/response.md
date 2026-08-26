---
title: RawNode SDSPA API Reference — Response APIs
description: SDSPA-aware render and docs response surfaces.
docPath: sdspa/api/response
docsSection: sdspa-api
tocDepth: 4
group: server-browser
keywords: api, response apis
---

# Response APIs

This reference documents the current source contract for **Response APIs**.

## Relevant methods
| Method | Result |
| --- | --- |
| `res.render()` | Ordinary RawNode View with optional SDSPA transformation |
| `res.docs()` | Documentation-aware Markdown/View rendering with SDSPA transformation |
| `res.markdown()` | Raw Markdown response (`text/markdown`) |
| `res.status()` | Sets response status before rendering |

```js
export default class GuideController {
  async show(req, res) {
    return await res.docs(
      'docs.guide',
      {
        title: 'Guide',
        docsCurrentPath: new URL(req.url, 'http://rawnode.local').pathname,
        docsCurrentDocKey: 'guide',
      },
      {
        layout: 'layouts/docs',
        sdspa: true,
        target: '#app',
        layoutTarget: '#rn-docs-layout',
        regions: ['#layout-menu'],
      },
    );
  }
}
```

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [Browser Package Exports](/docs/1.x/sdspa/api/browser-exports)
- [Router APIs](/docs/1.x/sdspa/api/router)
- [SdspaApplicationDefinition](/docs/1.x/sdspa/api/application-definition)
- [SdspaPageDefinition](/docs/1.x/sdspa/api/page-definition)
