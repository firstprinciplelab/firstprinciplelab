---
title: RawNode SDSPA — The SDSPA Mental Model
description: Build a precise model of routes, destination descriptors, browser transactions, and persistent shells
docPath: sdspa/fundamentals/mental-model
docsSection: sdspa
tocDepth: 4
chapter: 7
group: fundamentals
keywords: mental model, descriptor, transaction
---

# The SDSPA Mental Model

Think in destinations and transactions. A route produces a complete destination descriptor; the browser moves from the current descriptor to the next descriptor through a bounded state machine.

## In this chapter

- A page is the destination contract, not only HTML.
- A layout is the persistent shell identity and compatibility boundary.
- Assets and modules have owners, dependencies, required status, and lifecycle.
- A navigation is cancelable until commit and recoverable through snapshots and rollback.

## Canonical example

```text
Current Page Descriptor
    + Destination Page Descriptor
    + Runtime Configuration
    = Navigation Transaction
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **The SDSPA Mental Model describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [What SDSPA Is](/docs/1.x/sdspa/fundamentals/what-is-sdspa)
- [Why Server-Driven SPA?](/docs/1.x/sdspa/fundamentals/why-server-driven-spa)
- [Ownership Model and Runtime Boundaries](/docs/1.x/sdspa/fundamentals/ownership)
- [Initial Request vs SDSPA Navigation](/docs/1.x/sdspa/fundamentals/requests-and-navigation)

## Source authority

- `src/sdspa/contracts/SdspaPageDescriptor.js`
- `src/sdspa/contracts/SdspaLayoutDescriptor.js`
- `resources/assets/js/sdspa/client/NavigationStateMachine.js`
