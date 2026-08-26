---
title: RawNode SDSPA — Ownership Model and Runtime Boundaries
description: Define navigation, shell, page, region, module, Live, Reactive, and Editor ownership
docPath: sdspa/fundamentals/ownership
docsSection: sdspa
tocDepth: 4
chapter: 8
group: fundamentals
keywords: ownership, boundaries, navigation authority
---

# Ownership Model and Runtime Boundaries

Ownership prevents competing runtimes from intercepting the same links, mutating the same regions, or leaking page-scoped behavior across navigations.

## In this chapter

- `sdspa` owns navigation.
- `sdspa:layout`, `sdspa:page`, `sdspa:region`, and `sdspa:head` identify framework lifecycle owners.
- `reactive`, `live`, and `editor` retain their own local runtime responsibilities.
- The browser marks the active authority through `__RAWNODE_SDSPA_OWNER__` and navigation-owner globals.

## Canonical example

| Owner | Responsibility |
| --- | --- |
| sdspa | navigation transaction |
| sdspa:layout | persistent shell |
| sdspa:page | page content and page modules |
| sdspa:region | named shell region |
| reactive | reactive islands |
| live | Live components |
| editor | editor surfaces |

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Ownership Model and Runtime Boundaries describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Why Server-Driven SPA?](/docs/1.x/sdspa/fundamentals/why-server-driven-spa)
- [The SDSPA Mental Model](/docs/1.x/sdspa/fundamentals/mental-model)
- [Initial Request vs SDSPA Navigation](/docs/1.x/sdspa/fundamentals/requests-and-navigation)
- [Pages vs Views vs Routes vs Applications](/docs/1.x/sdspa/fundamentals/pages-views-routes-applications)

## Source authority

- `src/sdspa/core/constants.js`
- `resources/assets/js/sdspa/index.js`
- `resources/assets/js/sdspa/client/SdspaClient.js`
