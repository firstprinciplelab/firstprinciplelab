---
title: RawNode SDSPA Cookbook — Cookbook
description: Task-oriented, complete SDSPA recipes.
docPath: sdspa/cookbook
docsSection: sdspa-cookbook
tocDepth: 4
group: first-pages
keywords: cookbook, cookbook
---

# Cookbook

Choose a recipe by the application result you need. Every recipe keeps the server authoritative and uses the canonical SDSPA runtime.

## Result

This recipe produces a working **Cookbook** using the canonical server and browser runtime.

## Steps

1. Start with the minimal RNV or Markdown page.
2. Add a persistent shell before adding page-specific browser behavior.
3. Use the transactional-sidebar recipe for documentation contexts.
4. Use production-manifest only after the definition graph validates.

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
- [Controller with res.docs()](/docs/1.x/sdspa/cookbook/controller-with-res-docs)
