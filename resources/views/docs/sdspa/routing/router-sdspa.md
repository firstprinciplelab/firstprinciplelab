---
title: RawNode SDSPA — Router.sdspa()
description: Register explicit server-driven page routes through the canonical SDSPA routing surface
docPath: sdspa/routing/router-sdspa
docsSection: sdspa
tocDepth: 4
chapter: 21
group: routing-rendering
keywords: router.sdspa, routing, page route
---

# Router.sdspa()

`Router.sdspa(path, componentOrView, options)` is the explicit canonical route helper for an SDSPA destination.

## In this chapter

- The path must begin with `/`.
- The helper delegates to `Router.app()` and registers a real GET route.
- The handler resolves `sdspa.manager` and calls `renderRoute()`.
- Route metadata records SDSPA identity, format, targets, layout, assets, modules, regions, and Live participation.

## Canonical example

```js
import { Router } from '#Router';

Router.sdspa('/about', 'pages.about', {
    title: 'About RawNode',
    layout: 'layouts.app',
    target: '#app',
    layoutTarget: '#rn-layout',
  })
  .name('about');
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Router.sdspa() describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Integration Definitions](/docs/1.x/sdspa/application-model/integrations)
- [SDSPA Routing Models](/docs/1.x/sdspa/routing/models)
- [Router.spa() and Compatibility Aliases](/docs/1.x/sdspa/routing/router-spa)
- [Conventional MVC — Router.get() with res.render() and res.docs()](/docs/1.x/sdspa/routing/conventional-mvc)

## Source authority

- `src/routes/http/Router.js`
- `src/sdspa/server/SdspaManager.js`
