---
title: RawNode SDSPA — What SDSPA Is
description: Define SDSPA precisely and distinguish it from client-owned routers and partial HTML replacement
docPath: sdspa/fundamentals/what-is-sdspa
docsSection: sdspa
tocDepth: 4
chapter: 5
group: fundamentals
keywords: definition, server driven, spa
---

# What SDSPA Is

SDSPA means Server-Driven Single Page Application: the server selects and renders each destination, while the browser commits that destination without replacing a compatible document shell.

## In this chapter

- It is not a client-owned application route table.
- It is not merely `innerHTML` replacement.
- It is not the Live component protocol, though Live components can participate after commit.
- It is not dependent on WebSocket; ordinary navigation uses HTTP.

## Canonical example

```text
Server authority: route → middleware → authorization → data → view → descriptor
Browser mechanics: fetch → validate → transact → commit → activate → restore UI state
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **What SDSPA Is describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Overview — Architecture and Capability Map](/docs/1.x/sdspa/overview)
- [Installation, Enabling, and Browser Boot](/docs/1.x/sdspa/fundamentals/installation-and-browser-boot)
- [Why Server-Driven SPA?](/docs/1.x/sdspa/fundamentals/why-server-driven-spa)
- [The SDSPA Mental Model](/docs/1.x/sdspa/fundamentals/mental-model)

## Source authority

- `src/sdspa/server/SdspaManager.js`
- `src/sdspa/protocol/SdspaProtocol.js`
- `resources/assets/js/sdspa/client/SdspaClient.js`
