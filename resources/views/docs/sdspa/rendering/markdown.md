---
title: RawNode SDSPA — Markdown and Documentation View Formats
description: Render generic Markdown or documentation-aware Markdown as first-class SDSPA pages
docPath: sdspa/rendering/markdown
docsSection: sdspa
tocDepth: 4
chapter: 27
group: routing-rendering
keywords: markdown, docs format, view format
---

# Markdown and Documentation View Formats

Markdown and docs are first-class page formats. Both use `.md` sources, but `docs` adds the documentation resolver and context data expected by the official docs shell.

## In this chapter

- `format: "markdown"` compiles a Markdown page fragment.
- `format: "docs"` compiles Markdown and resolves documentation navigation/context data.
- Explicit `.md` and `.markdown` suffixes can be inferred when extension inference is enabled.
- Contradictory format and extension declarations fail closed.

## Canonical example

```js
import { Router } from '#Router';

Router.sdspa('/guide', 'docs.guide', {
    format: 'markdown',
    layout: 'layouts.docs',
    target: '#app',
    layoutTarget: '#rn-docs-layout',
    title: 'Guide',
  })
  .name('guide');
```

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

For this chapter, the important boundary is: **Markdown and Documentation View Formats describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Route Groups, Names, Parameters, Middleware, and Authorization](/docs/1.x/sdspa/routing/groups-and-middleware)
- [RNV Pages](/docs/1.x/sdspa/rendering/rnv)
- [Documentation Applications and Nested Documentation Contexts](/docs/1.x/sdspa/rendering/documentation)
- [Head, Status, Redirect, and Error Rendering](/docs/1.x/sdspa/rendering/head-and-errors)

## Source authority

- `src/sdspa/core/SdspaViewFormat.js`
- `src/sdspa/server/SdspaViewAdapter.js`
- `config/sdspa.js`
