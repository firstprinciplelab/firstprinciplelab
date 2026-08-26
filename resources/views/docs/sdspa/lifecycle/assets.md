---
title: RawNode SDSPA — Asset Transactions, Dependencies, and Import Maps
description: Prepare required assets and module graphs before commit using deterministic import-map-aware transactions
docPath: sdspa/lifecycle/assets
docsSection: sdspa
tocDepth: 4
chapter: 36
group: browser-lifecycle
keywords: asset transaction, dependencies, import maps
---

# Asset Transactions, Dependencies, and Import Maps

Assets are prepared transactionally before the old page leaves, committed with the DOM, finalized after activation, and rolled back if the navigation fails.

## In this chapter

- Descriptors support styles, modules, classic scripts, images, fonts, preloads, module-preloads, preconnects, fetches, JSON, and media.
- Ownership and scope determine retention and release.
- Dependencies are ordered and cycles must be rejected by analysis/validation.
- Import maps must exist before modules using mapped specifiers are imported.

## Canonical example

```js
static assets = [{
  id: 'reports-style',
  type: 'style',
  url: '/assets/css/reports.css',
  scope: 'page',
  required: true,
  blocking: true,
}];
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Asset Transactions, Dependencies, and Import Maps describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

## Production guidance

- Keep the server authoritative for routing, authorization, validation, status codes, redirects, and page data.
- Use one canonical browser client and avoid installing a second link/history owner.
- Declare required assets, modules, regions, and compatibility identities explicitly when they differ from inherited defaults.
- Run the relevant Studio doctor, validation, manifest, and browser acceptance checks before deployment.

## Common mistakes

- Treating a page as HTML only and omitting required assets, modules, head state, or region changes.
- Using different target or layout identities for direct requests and intercepted navigation.
- Copying internal descriptor plumbing into every application route instead of using the supported authoring surface.
- Assuming browser state can replace server authorization or tenant resolution.

## Related documentation

- [mount(), unmount(), activate(), and deactivate()](/docs/1.x/sdspa/lifecycle/module-hooks)
- [AbortSignal, Cancellation, and Superseded Navigation](/docs/1.x/sdspa/lifecycle/cancellation)
- [Regions, Head Reconciliation, DOM Commit, Morphing, and Rollback](/docs/1.x/sdspa/lifecycle/regions-and-dom)
- [Cache, Prefetch, Hydration, and Transitions](/docs/1.x/sdspa/lifecycle/cache-prefetch-hydration-transitions)

## Source authority

- `src/sdspa/contracts/SdspaAssetDescriptor.js`
- `resources/assets/js/sdspa/assets/AssetRuntime.js`
- `src/sdspa/studio/analysis/SdspaAssetGraph.js`
- `config/importmap.js`
