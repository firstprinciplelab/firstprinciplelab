---
title: RawNode SDSPA — Studio Pages — registerSdspaPage() and Route Activation
description: Compile application-owned page definitions into Router.sdspa() registrations and activate generated registrars
docPath: sdspa/routing/register-sdspa-page
docsSection: sdspa
tocDepth: 4
chapter: 24
group: routing-rendering
keywords: registerSdspaPage, studio page, route activation
---

# Studio Pages — registerSdspaPage() and Route Activation

`registerSdspaPage()` keeps generated route files concise while preserving the complete page-definition contract.

## In this chapter

- The helper normalizes the page once through `PageClass.from(PageClass)`.
- It forwards data, title, head, middleware, assets, modules, regions, cache, prefetch, hydration, transition, focus, scroll, security, and shell mode.
- It performs the actual `router.sdspa()` call and names the route.
- The page class is the source of truth; the route file only activates it.

## Canonical example

```js
import AccountSettings from '#app/Sdspa/Pages/AccountSettings.js';
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function registerAccountSettingsSdspaRoute(router) {
  return registerSdspaPage(router, AccountSettings);
}
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Studio Pages — registerSdspaPage() and Route Activation describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Router.spa() and Compatibility Aliases](/docs/1.x/sdspa/routing/router-spa)
- [Conventional MVC — Router.get() with res.render() and res.docs()](/docs/1.x/sdspa/routing/conventional-mvc)
- [Route Groups, Names, Parameters, Middleware, and Authorization](/docs/1.x/sdspa/routing/groups-and-middleware)
- [RNV Pages](/docs/1.x/sdspa/rendering/rnv)

## Source authority

- `src/sdspa/studio/routing/registerSdspaPage.js`
- `src/sdspa/studio/contracts/SdspaPageDefinition.js`
