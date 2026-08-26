---
title: RawNode SDSPA — Lifecycle Events
description: Observe navigation, assets, page departure, DOM commit, activation, readiness, cancellation, and failure events
docPath: sdspa/lifecycle/events
docsSection: sdspa
tocDepth: 4
chapter: 31
group: browser-lifecycle
keywords: lifecycle events, events, navigation
---

# Lifecycle Events

Lifecycle events are the public observation and extension points around the canonical transaction; they do not replace the state machine.

## In this chapter

- The before event is cancelable.
- Prepared, leaving, committed, activating, ready, cancelled, error, and prefetched events expose distinct phases.
- Studio records the same lifecycle names in a bounded history.
- Listeners must avoid taking navigation ownership or performing a second DOM commit.

## Canonical example

```js
const off = RawNode.sdspa.on('sdspa:navigation:ready', ({ page }) => {
  console.log('Ready:', page.id);
});

// Later
off?.();
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Lifecycle Events describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Head, Status, Redirect, and Error Rendering](/docs/1.x/sdspa/rendering/head-and-errors)
- [Navigation State Machine](/docs/1.x/sdspa/lifecycle/navigation-state-machine)
- [Links, Forms, and Programmatic Navigation](/docs/1.x/sdspa/lifecycle/links-forms-and-programmatic-navigation)
- [Page and Browser Module Lifecycles](/docs/1.x/sdspa/lifecycle/page-modules)

## Source authority

- `src/sdspa/core/constants.js`
- `resources/assets/js/sdspa/client/SdspaClient.js`
- `resources/assets/js/sdspa/studio/SdspaStudioRuntime.js`
