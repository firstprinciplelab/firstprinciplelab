---
title: RawNode SDSPA — Why Server-Driven SPA?
description: Explain the architectural benefits and tradeoffs of server-authoritative application navigation
docPath: sdspa/fundamentals/why-server-driven-spa
docsSection: sdspa
tocDepth: 4
chapter: 6
group: fundamentals
keywords: why, server-driven spa, tradeoffs
---

# Why Server-Driven SPA?

The server-driven model keeps one authorization, validation, rendering, and URL authority while still delivering persistent-shell navigation and deterministic frontend lifecycle behavior.

## In this chapter

- No duplicate client route table is required.
- Direct links, refreshes, crawlers, and non-JavaScript requests remain first-class.
- Page CSS and browser modules are part of the destination descriptor rather than ad-hoc reinitialization.
- Tradeoffs remain explicit: every destination requires a server round trip unless cached or prefetched, and the descriptor contract must stay compatible across deployments.

## Canonical example

```text
Traditional duplicated SPA:
  server routes + client routes + client data loaders + hydration agreement

RawNode SDSPA:
  one server route + one server-rendered destination + one browser transaction runtime
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Why Server-Driven SPA? describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Installation, Enabling, and Browser Boot](/docs/1.x/sdspa/fundamentals/installation-and-browser-boot)
- [What SDSPA Is](/docs/1.x/sdspa/fundamentals/what-is-sdspa)
- [The SDSPA Mental Model](/docs/1.x/sdspa/fundamentals/mental-model)
- [Ownership Model and Runtime Boundaries](/docs/1.x/sdspa/fundamentals/ownership)

## Source authority

- `src/sdspa/contracts/SdspaPageDescriptor.js`
- `resources/assets/js/sdspa/client/PageCache.js`
- `resources/assets/js/sdspa/client/PrefetchManager.js`
