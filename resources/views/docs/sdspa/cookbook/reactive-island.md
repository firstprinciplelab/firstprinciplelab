---
title: RawNode SDSPA Cookbook — Reactive Island
description: Mount a Reactive island in committed content.
docPath: sdspa/cookbook/reactive-island
docsSection: sdspa-cookbook
tocDepth: 4
group: integrations
keywords: cookbook, reactive island
---

# Reactive Island

Activate a small Reactive island inside a server-rendered SDSPA page.

## Result

This recipe produces a working **Reactive Island** using the canonical server and browser runtime.

## Steps

1. Keep SDSPA as navigation owner.
2. Mark the island explicitly.
3. Let the Reactive integration scan after commit.
4. Dispose effects and listeners when the page deactivates.

## Implementation

```html
<section data-rn-reactive="restaurant-filter">
  <input r-model="query" placeholder="Filter restaurants">
  <p r-text="summary"></p>
</section>
```

## Verification

- Open the destination directly and confirm a complete document response.
- Navigate from another compatible page and confirm no manual refresh is required.
- Inspect `RawNode.sdspa.status()` and ensure the current page, assets, integrations, and state machine report the expected result.
- Run the relevant Studio validation and doctor commands before committing the recipe to production.

## Failure behavior

Required asset, module, region, security, or protocol failures must reject the navigation or trigger the configured hard-navigation fallback. The recipe must never leave a partially activated page marked ready.

## Related documentation

- [Form Submission and Validation](/docs/1.x/sdspa/cookbook/forms-and-validation)
- [Authenticated SDSPA Area](/docs/1.x/sdspa/cookbook/authenticated-area)
- [Live Component](/docs/1.x/sdspa/cookbook/live-component)
- [Editor Workspace](/docs/1.x/sdspa/cookbook/editor-workspace)
