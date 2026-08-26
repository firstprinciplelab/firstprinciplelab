---
title: RawNode SDSPA — Regions, Head Reconciliation, DOM Commit, Morphing, and Rollback
description: Commit page, region, and head changes transactionally with morphing, replacement, and rollback
docPath: sdspa/lifecycle/regions-and-dom
docsSection: sdspa
tocDepth: 4
chapter: 37
group: browser-lifecycle
keywords: regions, head, dom commit, morphing, rollback
---

# Regions, Head Reconciliation, DOM Commit, Morphing, and Rollback

The DOM transaction can update the main page target, a whole layout target, and named regions while HeadManager independently reconciles managed head state.

## In this chapter

- Compatible shells preserve the layout and commit the page target.
- Named regions can morph or replace independently.
- DomCommitter returns a transaction snapshot used for rollback.
- Head and DOM snapshots are restored when later activation fails.

## Canonical example

```js
static regions = [{
  name: 'docs-sidebar',
  selector: '#layout-menu',
  mode: 'replace',
  required: true,
  owner: 'sdspa:region',
}];
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Regions, Head Reconciliation, DOM Commit, Morphing, and Rollback describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [AbortSignal, Cancellation, and Superseded Navigation](/docs/1.x/sdspa/lifecycle/cancellation)
- [Asset Transactions, Dependencies, and Import Maps](/docs/1.x/sdspa/lifecycle/assets)
- [Cache, Prefetch, Hydration, and Transitions](/docs/1.x/sdspa/lifecycle/cache-prefetch-hydration-transitions)
- [Scroll, Focus, History, Anchors, and Accessibility](/docs/1.x/sdspa/lifecycle/history-focus-scroll-accessibility)

## Source authority

- `resources/assets/js/sdspa/dom/DomCommitter.js`
- `resources/assets/js/sdspa/dom/HeadManager.js`
- `src/sdspa/contracts/SdspaPageDescriptor.js`
