---
title: RawNode SDSPA — Navigation State Machine
description: Understand every navigation state from interception through ready, failed, or cancelled
docPath: sdspa/lifecycle/navigation-state-machine
docsSection: sdspa
tocDepth: 4
chapter: 30
group: browser-lifecycle
keywords: navigation state, state machine, client
---

# Navigation State Machine

Every browser navigation moves through a constrained state machine, preventing out-of-order commits and making cancellation and diagnostics explicit.

## In this chapter

- Canonical states: `idle`, `intercepted`, `fetching`, `validated`, `preparing`, `leaving`, `committing`, `activating`, `ready`, `failed`, `cancelled`.
- Invalid transitions raise `SDSPA_NAVIGATION_TRANSITION_INVALID`.
- A new navigation cancels an active unfinished navigation as superseded.
- Terminal states retain duration and timeline data for diagnostics.

## Canonical example

```text
idle → intercepted → fetching → validated → preparing → leaving → committing → activating → ready
failed or cancelled → idle/intercepted
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Navigation State Machine describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Documentation Applications and Nested Documentation Contexts](/docs/1.x/sdspa/rendering/documentation)
- [Head, Status, Redirect, and Error Rendering](/docs/1.x/sdspa/rendering/head-and-errors)
- [Lifecycle Events](/docs/1.x/sdspa/lifecycle/events)
- [Links, Forms, and Programmatic Navigation](/docs/1.x/sdspa/lifecycle/links-forms-and-programmatic-navigation)

## Source authority

- `resources/assets/js/sdspa/client/NavigationStateMachine.js`
- `src/sdspa/core/constants.js`
