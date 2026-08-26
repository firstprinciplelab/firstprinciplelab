---
title: RawNode SDSPA Cookbook — Editor Workspace
description: Host an Editor-owned workspace region.
docPath: sdspa/cookbook/editor-workspace
docsSection: sdspa-cookbook
tocDepth: 4
group: integrations
keywords: cookbook, editor workspace
---

# Editor Workspace

Mount RawNode Editor inside an SDSPA-owned workspace.

## Result

This recipe produces a working **Editor Workspace** using the canonical server and browser runtime.

## Steps

1. Render the editor element on the server.
2. Declare Editor integration as required when the workspace cannot function without it.
3. Use page-scoped cleanup for editor listeners.
4. Preserve only the shell, not stale editor instances, across document changes.

## Implementation

```html
<raw-editor document-id="{{ documentId }}" endpoint="/api/editor" realtime="true"></raw-editor>
```

## Verification

- Open the destination directly and confirm a complete document response.
- Navigate from another compatible page and confirm no manual refresh is required.
- Inspect `RawNode.sdspa.status()` and ensure the current page, assets, integrations, and state machine report the expected result.
- Run the relevant Studio validation and doctor commands before committing the recipe to production.

## Failure behavior

Required asset, module, region, security, or protocol failures must reject the navigation or trigger the configured hard-navigation fallback. The recipe must never leave a partially activated page marked ready.

## Related documentation

- [Reactive Island](/docs/1.x/sdspa/cookbook/reactive-island)
- [Live Component](/docs/1.x/sdspa/cookbook/live-component)
- [Nested Documentation Application](/docs/1.x/sdspa/cookbook/nested-documentation)
- [Multi-Tenant SDSPA Application](/docs/1.x/sdspa/cookbook/multi-tenant-application)
