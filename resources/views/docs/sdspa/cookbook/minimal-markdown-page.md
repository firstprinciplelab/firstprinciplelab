---
title: RawNode SDSPA Cookbook — Minimal Markdown SDSPA Page
description: Build the smallest Markdown-backed page.
docPath: sdspa/cookbook/minimal-markdown-page
docsSection: sdspa-cookbook
tocDepth: 4
group: first-pages
keywords: cookbook, minimal markdown sdspa page
---

# Minimal Markdown SDSPA Page

Create a Markdown-backed application page without a page-specific browser module.

## Result

This recipe produces a working **Minimal Markdown SDSPA Page** using the canonical server and browser runtime.

## Steps

1. Create `resources/views/pages/guide.md`.
2. Set `format: "markdown"` or call `Router.markdownSpa()`.
3. Keep the layout in RNV and the page content in Markdown.
4. Clear View caches after renaming or changing the source format.

## Implementation

```js
import { Router } from '#Router';

Router.sdspa('/guide', 'docs.guide', {
    format: 'markdown',
    layout: 'layouts.docs',
    target: '#app',
    layoutTarget: '#rn-docs-layout',
    title: 'Guide',
  })
  .name('guide');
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
- [Minimal RNV SDSPA Page](/docs/1.x/sdspa/cookbook/minimal-rnv-page)
- [Controller with res.docs()](/docs/1.x/sdspa/cookbook/controller-with-res-docs)
- [Studio Page Definition](/docs/1.x/sdspa/cookbook/studio-page-definition)
