---
title: RawNode SDSPA — mount(), unmount(), activate(), and deactivate()
description: Implement browser lifecycle hooks that are abortable, idempotent, leak-safe, and transaction-aware
docPath: sdspa/lifecycle/module-hooks
docsSection: sdspa
tocDepth: 4
chapter: 34
group: browser-lifecycle
keywords: mount, unmount, activate, deactivate
---

# mount(), unmount(), activate(), and deactivate()

`mount()`, `unmount()`, `activate()`, and `deactivate()` are lifecycle hook names stored in module and integration descriptors.

## In this chapter

- `mount` and `unmount` are the common page-module hooks.
- `activate` and `deactivate` allow broader integration contracts.
- Hooks receive runtime context containing the root, page, signal, navigation identity, client, and events as available.
- Cleanup returned from mount is retained and executed during deactivation.

## Canonical example

```js
export async function mount(context = {}) {
  const { root, signal } = context;
  if (!root) throw new Error('SDSPA page target is unavailable.');

  const controller = new AbortController();
  signal?.addEventListener?.(
    'abort',
    () => controller.abort(signal.reason),
    { once: true },
  );

  root.addEventListener('click', onClick, {
    signal: controller.signal,
  });

  return () => controller.abort();
}

export async function unmount(context = {}) {
  context.root?.removeAttribute?.('aria-busy');
}
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **mount(), unmount(), activate(), and deactivate() describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Links, Forms, and Programmatic Navigation](/docs/1.x/sdspa/lifecycle/links-forms-and-programmatic-navigation)
- [Page and Browser Module Lifecycles](/docs/1.x/sdspa/lifecycle/page-modules)
- [AbortSignal, Cancellation, and Superseded Navigation](/docs/1.x/sdspa/lifecycle/cancellation)
- [Asset Transactions, Dependencies, and Import Maps](/docs/1.x/sdspa/lifecycle/assets)

## Source authority

- `src/sdspa/contracts/SdspaModuleDescriptor.js`
- `resources/assets/js/sdspa/integrations/IntegrationManager.js`
