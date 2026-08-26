---
title: RawNode SDSPA — Reactive Integration
description: Activate and dispose Reactive-owned islands inside SDSPA-committed content
docPath: sdspa/integrations/reactive
docsSection: sdspa
tocDepth: 4
chapter: 40
group: integrations
keywords: reactive, integration, islands
---

# Reactive Integration

Reactive integration activates explicitly declared Reactive islands after SDSPA commits the server-rendered destination and deactivates them when their owning page leaves.

## In this chapter

- SDSPA remains navigation authority.
- Reactive owns local signals, effects, stores, directives, and island cleanup.
- The integration module declares activation and deactivation hooks.
- A page without Reactive islands should not load the integration only for navigation.

## Canonical example

```html
<section data-rn-reactive="counter">
  <button r-on:click="increment">Increment</button>
  <output r-text="count"></output>
</section>
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Reactive Integration describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Cache, Prefetch, Hydration, and Transitions](/docs/1.x/sdspa/lifecycle/cache-prefetch-hydration-transitions)
- [Scroll, Focus, History, Anchors, and Accessibility](/docs/1.x/sdspa/lifecycle/history-focus-scroll-accessibility)
- [Live Integration](/docs/1.x/sdspa/integrations/live)
- [Editor Integration](/docs/1.x/sdspa/integrations/editor)

## Source authority

- `resources/assets/js/sdspa/app/integrations/reactive-sdspa-integration.js`
- `resources/assets/js/rawnode-reactive.js`
