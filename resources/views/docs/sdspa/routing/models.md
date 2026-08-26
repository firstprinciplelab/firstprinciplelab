---
title: RawNode SDSPA — SDSPA Routing Models
description: Compare direct SDSPA routes, aliases, MVC responses, Studio pages, Live pages, and route registrars
docPath: sdspa/routing/models
docsSection: sdspa
tocDepth: 4
chapter: 20
group: routing-rendering
keywords: routing models, router, mvc
---

# SDSPA Routing Models

RawNode supports several server authoring models that converge on the same canonical SDSPA manager and page descriptor.

## In this chapter

- `Router.sdspa()` and `Router.spa()` register page-oriented routes through `Router.app()`.
- `Router.get()` plus `res.render()` or `res.docs()` keeps conventional MVC and still transforms accepted navigation responses.
- Studio page definitions use `registerSdspaPage()` as the framework-owned adapter.
- `Router.markdownSpa()` and `Router.docsSpa()` are readable format conveniences, not separate browser routers.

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

For this chapter, the important boundary is: **SDSPA Routing Models describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Form Definitions](/docs/1.x/sdspa/application-model/forms)
- [Integration Definitions](/docs/1.x/sdspa/application-model/integrations)
- [Router.sdspa()](/docs/1.x/sdspa/routing/router-sdspa)
- [Router.spa() and Compatibility Aliases](/docs/1.x/sdspa/routing/router-spa)

## Source authority

- `src/routes/http/Router.js`
- `src/routes/http/Response.js`
- `src/sdspa/studio/routing/registerSdspaPage.js`
