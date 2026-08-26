---
title: RawNode SDSPA — SDSPA Studio — Registry, Discovery, and Definition Graph
description: Use Studio as the control plane for discovery, inspection, dependency graphs, and application architecture
docPath: sdspa/studio
docsSection: sdspa
tocDepth: 4
chapter: 44
group: studio-cli
keywords: sdspa studio, registry, discovery, definition graph
---

# SDSPA Studio — Registry, Discovery, and Definition Graph

SDSPA Studio is the control plane for application-owned definitions: it discovers the graph, validates contracts, analyzes ownership and dependencies, previews pages, compiles manifests, and generates source.

## In this chapter

- The canonical definition kinds are application, page, layout, region, module, form, integration, and asset.
- Conventional paths live under `app/Sdspa/*`, while views, stories, previews, snapshots, and manifests live in configured resource/storage paths.
- Studio commands are finite except the explicit local Studio server command.
- The browser Studio runtime observes the canonical client rather than creating another router.

## Canonical example

```bash
node raw sdspa:studio:doctor --refresh
node raw sdspa:routes --refresh
node raw sdspa:assets:doctor
node raw sdspa:lifecycle:doctor
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **SDSPA Studio — Registry, Discovery, and Definition Graph describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Editor Integration](/docs/1.x/sdspa/integrations/editor)
- [Custom Integrations and Integration Ownership](/docs/1.x/sdspa/integrations/custom)
- [Validation, Linting, Manifests, Stories, Preview, and Snapshots](/docs/1.x/sdspa/studio/validation)
- [CLI, Generators, Recursive Generation, and Application Scaffolding](/docs/1.x/sdspa/studio/cli)

## Source authority

- `src/sdspa/studio/SdspaStudioManager.js`
- `src/sdspa/studio/registry/SdspaDefinitionRegistry.js`
- `resources/assets/js/sdspa/studio/SdspaStudioRuntime.js`
