---
title: RawNode SDSPA Cookbook — Controller with res.docs()
description: Publish a docs-aware SDSPA response from MVC.
docPath: sdspa/cookbook/controller-with-res-docs
docsSection: sdspa-cookbook
tocDepth: 4
group: first-pages
keywords: cookbook, controller with res.docs()
---

# Controller with res.docs()

Render a docs-aware Markdown destination from a conventional controller.

## Result

This recipe produces a working **Controller with res.docs()** using the canonical server and browser runtime.

## Steps

1. Register a normal GET route.
2. Return `res.docs()` with the canonical docs layout, targets, and sidebar region.
3. Supply current path, document key, and navigation data.
4. Register the route before generic documentation fallbacks.

## Implementation

```js
export default class GuideController {
  async show(req, res) {
    return await res.docs('docs.guide',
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

## Verification

- Open the destination directly and confirm a complete document response.
- Navigate from another compatible page and confirm no manual refresh is required.
- Inspect `RawNode.sdspa.status()` and ensure the current page, assets, integrations, and state machine report the expected result.
- Run the relevant Studio validation and doctor commands before committing the recipe to production.

## Failure behavior

Required asset, module, region, security, or protocol failures must reject the navigation or trigger the configured hard-navigation fallback. The recipe must never leave a partially activated page marked ready.

## Related documentation

- [Minimal RNV SDSPA Page](/docs/1.x/sdspa/cookbook/minimal-rnv-page)
- [Minimal Markdown SDSPA Page](/docs/1.x/sdspa/cookbook/minimal-markdown-page)
- [Studio Page Definition](/docs/1.x/sdspa/cookbook/studio-page-definition)
- [Persistent Application Layout](/docs/1.x/sdspa/cookbook/persistent-layout)
