---
title: RawNode SDSPA Cookbook — Authenticated SDSPA Area
description: Protect an SDSPA route group and preserve navigation.
docPath: sdspa/cookbook/authenticated-area
docsSection: sdspa-cookbook
tocDepth: 4
group: enterprise
keywords: cookbook, authenticated sdspa area
---

# Authenticated SDSPA Area

Protect an SDSPA area with ordinary server middleware.

## Result

This recipe produces a working **Authenticated SDSPA Area** using the canonical server and browser runtime.

## Steps

1. Group routes under authentication middleware.
2. Resolve the current user on every protected request.
3. Do not trust cached browser state as authorization.
4. Use private page caches for user-specific pages.

## Implementation

```js
Router.group({ prefix: '/account', middleware: ['auth'] }, (router) => {
  router.sdspa('/settings', 'account.settings', {
    cache: { enabled: true, private: true, ttlMs: 15_000 },
  }).name('account.settings');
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

- [Page CSS and Browser Module](/docs/1.x/sdspa/cookbook/page-assets-and-module)
- [Form Submission and Validation](/docs/1.x/sdspa/cookbook/forms-and-validation)
- [Reactive Island](/docs/1.x/sdspa/cookbook/reactive-island)
- [Live Component](/docs/1.x/sdspa/cookbook/live-component)
