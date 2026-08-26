---
title: RawNode SDSPA — Quick Start — Your First SDSPA Page
description: Create and navigate a complete SDSPA page through the shortest supported path
docPath: sdspa/quick-start
docsSection: sdspa
tocDepth: 4
chapter: 2
group: start-here
keywords: quick start, first page, navigation
---

# Quick Start — Your First SDSPA Page

The shortest reliable path is one persistent layout, one page view, one `Router.sdspa()` route, and the canonical browser boot entry.

## In this chapter

- The layout must publish the page target and layout target that the route declares.
- The view can be RNV, generic Markdown, or docs-aware Markdown.
- The route should be registered before a broad wildcard fallback.
- Normal same-origin links are sufficient; the browser runtime decides whether to intercept them.

## Canonical example

```js picker
import { Router } from '#Router';

Router
  .sdspa('/about', 'pages.about', {
    title: 'About RawNode',
    layout: 'layouts.app',
    target: '#app',
    layoutTarget: '#rn-layout',
  })
  .name('about');
```



```html file="resources/views/layouts/sdspa.rnv" 
<!doctype html>
<html data-rn-sdspa data-rn-sdspa-target="#app" data-rn-sdspa-layout-target="#rn-layout">
  <head>
    @importmap
    <script type="module" src="/assets/js/rawnode-sdspa.js"></script>
  </head>

  <body>
    <div id="rn-layout">
      <nav>
        <a href="/about">About</a>
      </nav>
      <main id="app">{!! slot || content || '' !!}</main>
    </div>
  </body>
</html>
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Quick Start — Your First SDSPA Page describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Introduction](/docs/1.x/sdspa)
- [Overview — Architecture and Capability Map](/docs/1.x/sdspa/overview)
- [Installation, Enabling, and Browser Boot](/docs/1.x/sdspa/fundamentals/installation-and-browser-boot)
- [What SDSPA Is](/docs/1.x/sdspa/fundamentals/what-is-sdspa)

## Source authority

- `src/routes/http/Router.js`
- `src/sdspa/server/SdspaManager.js`
- `resources/assets/js/rawnode-sdspa.js`
- `resources/assets/js/sdspa/index.js`
