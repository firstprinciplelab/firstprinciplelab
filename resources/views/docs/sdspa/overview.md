---
title: RawNode SDSPA — Overview — Architecture and Capability Map
description: Map the server, protocol, browser runtime, application model, Studio, and production surface
docPath: sdspa/overview
docsSection: sdspa
tocDepth: 4
chapter: 3
group: start-here
keywords: overview, architecture, capability map
---

# Overview — Architecture and Capability Map

SDSPA is a coordinated system, not a link interceptor. The architecture is easiest to understand as a server compiler, a versioned page descriptor, and a transactional browser executor.

## In this chapter

- Server core: configuration, request detection, rendering, descriptors, security, manifests, metrics, health, and diagnostics.
- Browser core: response parsing, state machine, cache, prefetch, asset runtime, integrations, head management, DOM commit, focus, scroll, and history.
- Application model: applications, pages, layouts, regions, assets, modules, forms, and integrations.
- Control plane: SDSPA Studio discovery, graphs, validation, previews, stories, snapshots, manifests, diagnostics, and generators.

## Canonical example

```text
HTTP route → controller/View/Markdown → SdspaManager → SdspaPageDescriptor
    → browser fetch → validate → prepare assets/modules → leave old page
    → commit head/DOM/regions → activate new page → history/focus/scroll → ready
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Overview — Architecture and Capability Map describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Introduction](/docs/1.x/sdspa)
- [Quick Start — Your First SDSPA Page](/docs/1.x/sdspa/quick-start)
- [Installation, Enabling, and Browser Boot](/docs/1.x/sdspa/fundamentals/installation-and-browser-boot)
- [What SDSPA Is](/docs/1.x/sdspa/fundamentals/what-is-sdspa)

## Source authority

- `src/sdspa/index.js`
- `src/sdspa/contracts/SdspaPageDescriptor.js`
- `resources/assets/js/sdspa/client/SdspaClient.js`
- `src/sdspa/studio/SdspaStudioManager.js`
