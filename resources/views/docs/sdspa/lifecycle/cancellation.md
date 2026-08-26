---
title: RawNode SDSPA — AbortSignal, Cancellation, and Superseded Navigation
description: Handle user cancellation, newer navigations, timeouts, abort propagation, and safe cleanup
docPath: sdspa/lifecycle/cancellation
docsSection: sdspa
tocDepth: 4
chapter: 35
group: browser-lifecycle
keywords: AbortSignal, cancellation, superseded navigation
---

# AbortSignal, Cancellation, and Superseded Navigation

AbortSignal is the shared cancellation boundary for network work, module preparation, page data, and page-owned browser behavior.

## In this chapter

- A newer navigation aborts the active navigation.
- The state machine asserts navigation identity before every critical phase.
- Page data providers can call `signal?.throwIfAborted?.()`.
- Module cleanup should be tied to a local AbortController linked to the navigation signal.

## Canonical example

```js
static async data({ signal }) {
  signal?.throwIfAborted?.();
  const result = await service.load({ signal });
  signal?.throwIfAborted?.();
  return result;
}
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **AbortSignal, Cancellation, and Superseded Navigation describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Page and Browser Module Lifecycles](/docs/1.x/sdspa/lifecycle/page-modules)
- [mount(), unmount(), activate(), and deactivate()](/docs/1.x/sdspa/lifecycle/module-hooks)
- [Asset Transactions, Dependencies, and Import Maps](/docs/1.x/sdspa/lifecycle/assets)
- [Regions, Head Reconciliation, DOM Commit, Morphing, and Rollback](/docs/1.x/sdspa/lifecycle/regions-and-dom)

## Source authority

- `resources/assets/js/sdspa/client/SdspaClient.js`
- `resources/assets/js/sdspa/client/NavigationStateMachine.js`
- `src/sdspa/studio/contracts/SdspaPageDefinition.js`
