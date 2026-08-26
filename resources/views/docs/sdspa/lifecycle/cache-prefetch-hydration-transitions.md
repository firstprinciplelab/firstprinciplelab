---
title: RawNode SDSPA — Cache, Prefetch, Hydration, and Transitions
description: Coordinate cached descriptors, intent prefetching, hydration, transition timing, and resource ownership
docPath: sdspa/lifecycle/cache-prefetch-hydration-transitions
docsSection: sdspa
tocDepth: 4
chapter: 38
group: browser-lifecycle
keywords: cache, prefetch, hydration, transitions
---

# Cache, Prefetch, Hydration, and Transitions

Page cache, intent prefetch, hydration policy, and transition metadata reduce latency without changing server authority.

## In this chapter

- PageCache is bounded by entries, bytes, TTL, and tags.
- PrefetchManager schedules bounded work and the client ignores cross-origin prefetches.
- Hydration defaults to `mode: auto` and can be required by a destination.
- Transition metadata is descriptive; application CSS and integration hooks perform the visual behavior.

## Canonical example

```js
static cache = { enabled: true, private: true, ttlMs: 30_000 };
static prefetch = { enabled: true, mode: 'intent' };
static hydration = { mode: 'auto', required: false };
static transition = { name: 'fade' };
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Cache, Prefetch, Hydration, and Transitions describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Asset Transactions, Dependencies, and Import Maps](/docs/1.x/sdspa/lifecycle/assets)
- [Regions, Head Reconciliation, DOM Commit, Morphing, and Rollback](/docs/1.x/sdspa/lifecycle/regions-and-dom)
- [Scroll, Focus, History, Anchors, and Accessibility](/docs/1.x/sdspa/lifecycle/history-focus-scroll-accessibility)
- [Reactive Integration](/docs/1.x/sdspa/integrations/reactive)

## Source authority

- `resources/assets/js/sdspa/client/PageCache.js`
- `resources/assets/js/sdspa/client/PrefetchManager.js`
- `src/sdspa/contracts/SdspaPageDescriptor.js`
