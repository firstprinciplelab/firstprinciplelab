---
title: RawNode SDSPA — Layouts, Targets, and Shell Compatibility
description: Understand page targets, layout targets, compatibility keys, builds, and shell persistence
docPath: sdspa/fundamentals/layouts-and-targets
docsSection: sdspa
tocDepth: 4
chapter: 11
group: fundamentals
keywords: layouts, targets, compatibility
---

# Layouts, Targets, and Shell Compatibility

The page target receives destination content; the layout target identifies the persistent or replaceable shell. Compatibility depends on layout identity, targets, build identity, and import-map identity.

## In this chapter

- `target` defaults to `#app`.
- `layoutTarget` defaults to `#rn-layout`; the official docs shell uses `#rn-docs-layout`.
- A layout descriptor carries its key, version, build ID, import-map identity, assets, regions, and fingerprint.
- A mismatched target or layout identity must fail or fall back rather than commit into the wrong shell.

## Canonical example

```rnv
<div id="rn-layout" data-rn-layout="layouts.app">
  <nav>Persistent navigation</nav>
  <div id="app">{!! slot || content || '' !!}</div>
</div>
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Layouts, Targets, and Shell Compatibility describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Initial Request vs SDSPA Navigation](/docs/1.x/sdspa/fundamentals/requests-and-navigation)
- [Pages vs Views vs Routes vs Applications](/docs/1.x/sdspa/fundamentals/pages-views-routes-applications)
- [Page Definitions, Data, and Variables](/docs/1.x/sdspa/application-model/pages)
- [Application Definitions](/docs/1.x/sdspa/application-model/applications)

## Source authority

- `src/sdspa/contracts/SdspaLayoutDescriptor.js`
- `src/sdspa/contracts/SdspaLayoutIdentity.js`
- `resources/assets/js/sdspa/dom/DomCommitter.js`
