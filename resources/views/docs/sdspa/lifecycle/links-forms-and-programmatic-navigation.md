---
title: RawNode SDSPA — Links, Forms, and Programmatic Navigation
description: Use normal links, intercepted forms, navigate(), and progressive enhancement safely
docPath: sdspa/lifecycle/links-forms-and-programmatic-navigation
docsSection: sdspa
tocDepth: 4
chapter: 32
group: browser-lifecycle
keywords: links, forms, programmatic navigation
---

# Links, Forms, and Programmatic Navigation

Normal same-origin links and eligible forms are progressively enhanced; programmatic navigation uses the exported runtime helpers or active client.

## In this chapter

- Modified clicks, downloads, external origins, and incompatible targets are not intercepted.
- Form interception respects method and multipart/unsafe-form configuration.
- `navigate()`, `prefetch()`, `reload()`, `back()`, and `forward()` are public browser operations.
- The server remains authoritative for validation and authorization.

## Canonical example

```js
import {
  bootSdspa,
  navigate,
  prefetch,
  status,
} from '#sdspa';

await bootSdspa();
await prefetch('/reports');
await navigate('/reports');
console.log(status());
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Links, Forms, and Programmatic Navigation describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Navigation State Machine](/docs/1.x/sdspa/lifecycle/navigation-state-machine)
- [Lifecycle Events](/docs/1.x/sdspa/lifecycle/events)
- [Page and Browser Module Lifecycles](/docs/1.x/sdspa/lifecycle/page-modules)
- [mount(), unmount(), activate(), and deactivate()](/docs/1.x/sdspa/lifecycle/module-hooks)

## Source authority

- `resources/assets/js/sdspa/support/dom.js`
- `resources/assets/js/sdspa/client/SdspaClient.js`
- `resources/assets/js/sdspa/index.js`
