---
title: RawNode SDSPA Cookbook — Transactional Documentation Sidebar
description: Update a named sidebar region with the page.
docPath: sdspa/cookbook/transactional-sidebar
docsSection: sdspa-cookbook
tocDepth: 4
group: shells-transactions
keywords: cookbook, transactional documentation sidebar
---

# Transactional Documentation Sidebar

Update a documentation sidebar and article in one navigation transaction.

## Result

This recipe produces a working **Transactional Documentation Sidebar** using the canonical server and browser runtime.

## Steps

1. Render `#layout-menu` from the same server document as the article.
2. Declare the sidebar as a required region.
3. Provide a context-specific menu tree.
4. Keep the docs shell compatible while allowing the sidebar HTML to change.

## Implementation

```js
return await res.docs('docs.sdspa.index', data, {
  layout: 'layouts/docs',
  sdspa: true,
  target: '#app',
  layoutTarget: '#rn-docs-layout',
  regions: [{ selector: '#layout-menu', mode: 'replace', required: true }],
});
```

## Verification

- Open the destination directly and confirm a complete document response.
- Navigate from another compatible page and confirm no manual refresh is required.
- Inspect `RawNode.sdspa.status()` and ensure the current page, assets, integrations, and state machine report the expected result.
- Run the relevant Studio validation and doctor commands before committing the recipe to production.

## Failure behavior

Required asset, module, region, security, or protocol failures must reject the navigation or trigger the configured hard-navigation fallback. The recipe must never leave a partially activated page marked ready.

## Related documentation

- [Studio Page Definition](/docs/1.x/sdspa/cookbook/studio-page-definition)
- [Persistent Application Layout](/docs/1.x/sdspa/cookbook/persistent-layout)
- [Page CSS and Browser Module](/docs/1.x/sdspa/cookbook/page-assets-and-module)
- [Form Submission and Validation](/docs/1.x/sdspa/cookbook/forms-and-validation)
