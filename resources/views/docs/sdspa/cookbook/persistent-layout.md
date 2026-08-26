---
title: RawNode SDSPA Cookbook — Persistent Application Layout
description: Keep a compatible shell mounted across navigation.
docPath: sdspa/cookbook/persistent-layout
docsSection: sdspa-cookbook
tocDepth: 4
group: shells-transactions
keywords: cookbook, persistent application layout
---

# Persistent Application Layout

Build a shell that remains mounted across compatible pages.

## Result

This recipe produces a working **Persistent Application Layout** using the canonical server and browser runtime.

## Steps

1. Give the shell a stable layout key and target.
2. Keep the page outlet inside the layout target.
3. Publish matching route and response layout identities.
4. Test DOM-node identity across navigation.

## Implementation

```js
const before = document.querySelector('#rn-layout');
await RawNode.sdspa.navigate('/reports');
console.assert(before === document.querySelector('#rn-layout'));
```

## Verification

- Open the destination directly and confirm a complete document response.
- Navigate from another compatible page and confirm no manual refresh is required.
- Inspect `RawNode.sdspa.status()` and ensure the current page, assets, integrations, and state machine report the expected result.
- Run the relevant Studio validation and doctor commands before committing the recipe to production.

## Failure behavior

Required asset, module, region, security, or protocol failures must reject the navigation or trigger the configured hard-navigation fallback. The recipe must never leave a partially activated page marked ready.

## Related documentation

- [Controller with res.docs()](/docs/1.x/sdspa/cookbook/controller-with-res-docs)
- [Studio Page Definition](/docs/1.x/sdspa/cookbook/studio-page-definition)
- [Transactional Documentation Sidebar](/docs/1.x/sdspa/cookbook/transactional-sidebar)
- [Page CSS and Browser Module](/docs/1.x/sdspa/cookbook/page-assets-and-module)
