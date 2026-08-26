---
title: RawNode SDSPA Cookbook — Page CSS and Browser Module
description: Load page-scoped assets and mount browser behavior.
docPath: sdspa/cookbook/page-assets-and-module
docsSection: sdspa-cookbook
tocDepth: 4
group: shells-transactions
keywords: cookbook, page css and browser module
---

# Page CSS and Browser Module

Attach page CSS and browser lifecycle behavior as descriptor-owned dependencies.

## Result

This recipe produces a working **Page CSS and Browser Module** using the canonical server and browser runtime.

## Steps

1. Declare the stylesheet with page scope and required status.
2. Declare the module through a browser-importable URL or import-map specifier.
3. Export mount and unmount hooks.
4. Let asset/module failure reject and roll back the transaction.

## Implementation

```js
static assets = [{ id: 'chart-css', type: 'style', url: '/assets/css/chart.css', scope: 'page', required: true }];
static modules = [{ id: 'chart-page', specifier: '/assets/js/pages/chart.js', required: true, mount: 'mount', unmount: 'unmount' }];
```

## Verification

- Open the destination directly and confirm a complete document response.
- Navigate from another compatible page and confirm no manual refresh is required.
- Inspect `RawNode.sdspa.status()` and ensure the current page, assets, integrations, and state machine report the expected result.
- Run the relevant Studio validation and doctor commands before committing the recipe to production.

## Failure behavior

Required asset, module, region, security, or protocol failures must reject the navigation or trigger the configured hard-navigation fallback. The recipe must never leave a partially activated page marked ready.

## Related documentation

- [Persistent Application Layout](/docs/1.x/sdspa/cookbook/persistent-layout)
- [Transactional Documentation Sidebar](/docs/1.x/sdspa/cookbook/transactional-sidebar)
- [Form Submission and Validation](/docs/1.x/sdspa/cookbook/forms-and-validation)
- [Authenticated SDSPA Area](/docs/1.x/sdspa/cookbook/authenticated-area)
