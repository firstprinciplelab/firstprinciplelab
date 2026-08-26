---
title: RawNode SDSPA — Documentation Applications and Nested Documentation Contexts
description: Build persistent documentation shells, context-specific sidebars, nested sections, and Markdown catalogs
docPath: sdspa/rendering/documentation
docsSection: sdspa
tocDepth: 4
chapter: 28
group: routing-rendering
keywords: documentation application, nested docs, sidebar
---

# Documentation Applications and Nested Documentation Contexts

A documentation application combines Markdown articles, a persistent docs layout, a catalog-backed sidebar, transactional regions, breadcrumbs, TOC metadata, and deterministic previous/next sequencing.

## In this chapter

- Use `layouts/docs`, `#app`, and `#rn-docs-layout` consistently.
- Declare `#layout-menu` as a region when the sidebar changes across contexts.
- Set `docsContext`, `docsCurrentPath`, and `docsCurrentDocKey` so the View resolver selects the correct section.
- Register dedicated documentation routes before generic docs fallbacks.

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

For this chapter, the important boundary is: **Documentation Applications and Nested Documentation Contexts describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [RNV Pages](/docs/1.x/sdspa/rendering/rnv)
- [Markdown and Documentation View Formats](/docs/1.x/sdspa/rendering/markdown)
- [Head, Status, Redirect, and Error Rendering](/docs/1.x/sdspa/rendering/head-and-errors)
- [Navigation State Machine](/docs/1.x/sdspa/lifecycle/navigation-state-machine)

## Source authority

- `src/routes/http/Response.js`
- `src/sdspa/server/SdspaManager.js`
- `config/docs/index.js`
- `resources/views/layouts/docs.rnv`
