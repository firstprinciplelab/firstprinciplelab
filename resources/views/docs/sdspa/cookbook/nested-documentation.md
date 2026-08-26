---
title: RawNode SDSPA Cookbook — Nested Documentation Application
description: Build nested contexts and sidebars.
docPath: sdspa/cookbook/nested-documentation
docsSection: sdspa-cookbook
tocDepth: 4
group: enterprise
keywords: cookbook, nested documentation application
---

# Nested Documentation Application

Build nested documentation contexts with separate sidebars and one persistent docs shell.

## Result

This recipe produces a working **Nested Documentation Application** using the canonical server and browser runtime.

## Steps

1. Give each context a specific `docsContext` key.
2. Use catalog-backed routes and previous/next sequencing.
3. Render the sidebar as a transaction region.
4. Register specific contexts before generic documentation routes.

## Implementation

```text
/docs/1.x/sdspa
/docs/1.x/sdspa/cookbook
/docs/1.x/sdspa/troubleshooting
/docs/1.x/sdspa/api
```

## Verification

- Open the destination directly and confirm a complete document response.
- Navigate from another compatible page and confirm no manual refresh is required.
- Inspect `RawNode.sdspa.status()` and ensure the current page, assets, integrations, and state machine report the expected result.
- Run the relevant Studio validation and doctor commands before committing the recipe to production.

## Failure behavior

Required asset, module, region, security, or protocol failures must reject the navigation or trigger the configured hard-navigation fallback. The recipe must never leave a partially activated page marked ready.

## Related documentation

- [Live Component](/docs/1.x/sdspa/cookbook/live-component)
- [Editor Workspace](/docs/1.x/sdspa/cookbook/editor-workspace)
- [Multi-Tenant SDSPA Application](/docs/1.x/sdspa/cookbook/multi-tenant-application)
- [Production Manifest Deployment](/docs/1.x/sdspa/cookbook/production-manifest)
