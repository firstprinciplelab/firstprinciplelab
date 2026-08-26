---
title: RawNode SDSPA
description: Introduce RawNode SDSPA, the problem it solves, and when to use it
docPath: sdspa
docsSection: sdspa
tocDepth: 4
chapter: 1
group: start-here
keywords: sdspa, introduction, server-driven
---

# RawNode SDSPA

RawNode SDSPA is the server-authoritative application runtime that lets ordinary RawNode routes and views navigate with SPA-grade continuity without moving application routing, authorization, or rendering authority into the browser.

## In this chapter

- The server still owns route matching, middleware, controllers, authorization, status codes, redirects, page data, layouts, RNV, and Markdown.
- The browser owns the navigation transaction: request negotiation, validation, assets, module lifecycle, head reconciliation, DOM commit, history, focus, scroll, and rollback.
- A direct request and an intercepted navigation reach the same server route and produce two representations of the same destination contract.
- The canonical browser runtime is singleton-owned and publishes itself through `RawNode.sdspa`, `rawnode.sdspa`, `RawNodeSdspa`, and `rawnodeSdspa`.

## Canonical example

```js
'use strict';

// routes/web.js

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

For this chapter, the important boundary is: **Introduction describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Quick Start — Your First SDSPA Page](/docs/1.x/sdspa/quick-start)
- [Overview — Architecture and Capability Map](/docs/1.x/sdspa/overview)
- [Installation, Enabling, and Browser Boot](/docs/1.x/sdspa/fundamentals/installation-and-browser-boot)

## Source authority

- `src/sdspa/index.js`
- `src/sdspa/server/SdspaManager.js`
- `resources/assets/js/sdspa/index.js`
- `resources/assets/js/sdspa/client/SdspaClient.js`
