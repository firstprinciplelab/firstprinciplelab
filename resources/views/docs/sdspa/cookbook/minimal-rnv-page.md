---
title: RawNode SDSPA Cookbook — Minimal RNV SDSPA Page
description: Build the smallest RNV-backed page.
docPath: sdspa/cookbook/minimal-rnv-page
docsSection: sdspa-cookbook
tocDepth: 4
group: first-pages
keywords: cookbook, minimal rnv sdspa page
---

# Minimal RNV SDSPA Page

Create the smallest RNV-backed SDSPA page.

## Result

This recipe produces a working **Minimal RNV SDSPA Page** using the canonical server and browser runtime.

## Steps

1. Create `resources/views/pages/hello.rnv`.
2. Declare the route with `Router.sdspa()`.
3. Use a layout containing `#rn-layout` and `#app`.
4. Link with a normal same-origin anchor.

## Implementation

```js
import { Router } from '#Router';

Router.sdspa('/about', 'pages.about', {
    title: 'About RawNode',
    layout: 'layouts.app',
    target: '#app',
    layoutTarget: '#rn-layout',
  })
  .name('about');
```

## Verification

- Open the destination directly and confirm a complete document response.
- Navigate from another compatible page and confirm no manual refresh is required.
- Inspect `RawNode.sdspa.status()` and ensure the current page, assets, integrations, and state machine report the expected result.
- Run the relevant Studio validation and doctor commands before committing the recipe to production.

## Failure behavior

Required asset, module, region, security, or protocol failures must reject the navigation or trigger the configured hard-navigation fallback. The recipe must never leave a partially activated page marked ready.

## Related documentation

- [Cookbook](/docs/1.x/sdspa/cookbook)
- [Minimal Markdown SDSPA Page](/docs/1.x/sdspa/cookbook/minimal-markdown-page)
- [Controller with res.docs()](/docs/1.x/sdspa/cookbook/controller-with-res-docs)
- [Studio Page Definition](/docs/1.x/sdspa/cookbook/studio-page-definition)
