---
title: RawNode SDSPA — Router.spa() and Compatibility Aliases
description: Use the concise compatibility alias and understand how it converges on the canonical route implementation
docPath: sdspa/routing/router-spa
docsSection: sdspa
tocDepth: 4
chapter: 22
group: routing-rendering
keywords: router.spa, aliases, compatibility
---

# Router.spa() and Compatibility Aliases

`Router.spa()` is a short compatibility/convenience alias of `Router.app()`, while `Router.markdownSpa()` and `Router.docsSpa()` select first-class view formats.

## In this chapter

- `Router.spa()` and `Router.sdspa()` have the same execution path.
- Use `Router.sdspa()` in framework documentation when the explicit name improves clarity.
- `markdownSpa()` forces `format: "markdown"`.
- `docsSpa()` forces `format: "docs"`.

## Canonical example

```js
import { Router } from '#Router';

Router.docsSpa('/docs/guide', 'docs.guide', {
    layout: 'layouts.docs',
    target: '#app',
    layoutTarget: '#rn-docs-layout',
    title: 'Guide',
  })
  .name('docs.guide');
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Router.spa() and Compatibility Aliases describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [SDSPA Routing Models](/docs/1.x/sdspa/routing/models)
- [Router.sdspa()](/docs/1.x/sdspa/routing/router-sdspa)
- [Conventional MVC — Router.get() with res.render() and res.docs()](/docs/1.x/sdspa/routing/conventional-mvc)
- [Studio Pages — registerSdspaPage() and Route Activation](/docs/1.x/sdspa/routing/register-sdspa-page)

## Source authority

- `src/routes/http/Router.js`
