---
title: RawNode SDSPA — Page and Browser Module Lifecycles
description: Understand outgoing page teardown, incoming module preparation, activation, cleanup, and ownership
docPath: sdspa/lifecycle/page-modules
docsSection: sdspa
tocDepth: 4
chapter: 33
group: browser-lifecycle
keywords: page lifecycle, browser modules, cleanup
---

# Page and Browser Module Lifecycles

Page modules are ESM lifecycle units described by `SdspaModuleDescriptor` and activated by `IntegrationManager` after the destination DOM exists.

## In this chapter

- A module has an ID, specifier, dependencies, scope, required flag, hooks, props, metadata, timeout, and fingerprint.
- Required module failure rejects the transaction.
- Outgoing activations are deactivated before the incoming DOM is committed.
- Modules must clean up listeners, timers, observers, and retained DOM references.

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

For this chapter, the important boundary is: **Page and Browser Module Lifecycles describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Lifecycle Events](/docs/1.x/sdspa/lifecycle/events)
- [Links, Forms, and Programmatic Navigation](/docs/1.x/sdspa/lifecycle/links-forms-and-programmatic-navigation)
- [mount(), unmount(), activate(), and deactivate()](/docs/1.x/sdspa/lifecycle/module-hooks)
- [AbortSignal, Cancellation, and Superseded Navigation](/docs/1.x/sdspa/lifecycle/cancellation)

## Source authority

- `src/sdspa/contracts/SdspaModuleDescriptor.js`
- `resources/assets/js/sdspa/integrations/IntegrationManager.js`
