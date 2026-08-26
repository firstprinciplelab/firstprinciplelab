---
title: RawNode SDSPA — RNV Pages
description: Render RawNode View templates as SDSPA page content inside compatible shells
docPath: sdspa/rendering/rnv
docsSection: sdspa
tocDepth: 4
chapter: 26
group: routing-rendering
keywords: rnv, rawnode view, templates
---

# RNV Pages

RNV is the default SDSPA page format and uses the ordinary RawNode View renderer.

## In this chapter

- A logical view such as `pages.about` resolves through the RNV view resolver.
- RNV supports layouts, components, directives, import maps, and RawNode View output-safety rules.
- Use `{{ value }}` for escaped output and `{!! trustedHtml !!}` only at an explicit trusted boundary.
- The route format defaults to `rnv` when no other format is declared.

## Canonical example

```rnv
<article data-page="about">
  <h1>{{ title || 'About' }}</h1>
  <p>{{ summary || '' }}</p>
</article>
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **RNV Pages describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Studio Pages — registerSdspaPage() and Route Activation](/docs/1.x/sdspa/routing/register-sdspa-page)
- [Route Groups, Names, Parameters, Middleware, and Authorization](/docs/1.x/sdspa/routing/groups-and-middleware)
- [Markdown and Documentation View Formats](/docs/1.x/sdspa/rendering/markdown)
- [Documentation Applications and Nested Documentation Contexts](/docs/1.x/sdspa/rendering/documentation)

## Source authority

- `src/sdspa/server/SdspaViewAdapter.js`
- `src/sdspa/core/SdspaViewFormat.js`
- `src/view compatibility profile`
