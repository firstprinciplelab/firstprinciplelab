---
title: RawNode SDSPA — Conventional MVC — Router.get() with res.render() and res.docs()
description: Publish SDSPA-aware responses from controllers while preserving ordinary MVC routing
docPath: sdspa/routing/conventional-mvc
docsSection: sdspa
tocDepth: 4
chapter: 23
group: routing-rendering
keywords: router.get, res.render, res.docs, mvc
---

# Conventional MVC — Router.get() with res.render() and res.docs()

Conventional MVC remains a first-class SDSPA authoring model: a normal GET route calls a controller, and the controller returns `res.render()` or `res.docs()` with SDSPA-aware options.

## In this chapter

- The server route, middleware, controller, authorization, and data flow remain unchanged.
- `Response.docs()` renders through RawNode View and hands the trusted document to the canonical manager.
- The same route serves direct requests and accepted SDSPA navigations.
- This model is ideal for the official RawNode documentation.

## Canonical example

```js
export default class GuideController {
  async show(req, res) {
    return await res.docs('docs.guide',
      {
        title: 'Guide',
        docsCurrentPath: new URL(req.url, 'http://rawnode.local').pathname,
        docsCurrentDocKey: 'guide',
      },
      {
        layout: 'layouts/docs',
        sdspa: true,
        target: '#app',
        layoutTarget: '#rn-docs-layout',
        regions: ['#layout-menu'],
      },
    );
  }
}
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Conventional MVC — Router.get() with res.render() and res.docs() describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Router.sdspa()](/docs/1.x/sdspa/routing/router-sdspa)
- [Router.spa() and Compatibility Aliases](/docs/1.x/sdspa/routing/router-spa)
- [Studio Pages — registerSdspaPage() and Route Activation](/docs/1.x/sdspa/routing/register-sdspa-page)
- [Route Groups, Names, Parameters, Middleware, and Authorization](/docs/1.x/sdspa/routing/groups-and-middleware)

## Source authority

- `src/routes/http/Response.js`
- `src/sdspa/server/SdspaManager.js`
