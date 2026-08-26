---
title: RawNode SDSPA — Editor Integration
description: Host Editor-owned workspaces and lifecycle-managed editing surfaces inside SDSPA applications
docPath: sdspa/integrations/editor
docsSection: sdspa
tocDepth: 4
chapter: 42
group: integrations
keywords: editor, integration, workspace
---

# Editor Integration

Editor integration preserves Editor ownership of editor canvases while SDSPA controls page navigation and the surrounding application shell.

## In this chapter

- The Editor runtime should mount only after its target exists.
- Editor-local state and realtime collaboration remain Editor concerns.
- Navigation deactivation must release editor listeners and page-owned resources.
- Required editor activation failure must fail the page transaction rather than leave a half-active workspace.

## Canonical example

```html
<raw-editor
  document-id="{{ documentId }}"
  endpoint="/api/editor"
  realtime="true">
</raw-editor>
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Editor Integration describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Reactive Integration](/docs/1.x/sdspa/integrations/reactive)
- [Live Integration](/docs/1.x/sdspa/integrations/live)
- [Custom Integrations and Integration Ownership](/docs/1.x/sdspa/integrations/custom)
- [SDSPA Studio — Registry, Discovery, and Definition Graph](/docs/1.x/sdspa/studio)

## Source authority

- `resources/assets/js/sdspa/app/integrations/editor-sdspa-integration.js`
- `resources/assets/js/editor/RawEditor.js`
