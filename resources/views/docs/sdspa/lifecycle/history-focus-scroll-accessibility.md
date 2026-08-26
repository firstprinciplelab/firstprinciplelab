---
title: RawNode SDSPA — Scroll, Focus, History, Anchors, and Accessibility
description: Preserve history semantics, restore focus and scroll, honor anchors, and announce navigation accessibly
docPath: sdspa/lifecycle/history-focus-scroll-accessibility
docsSection: sdspa
tocDepth: 4
chapter: 39
group: browser-lifecycle
keywords: scroll, focus, history, anchors, accessibility
---

# Scroll, Focus, History, Anchors, and Accessibility

History, focus, scroll, anchors, form state, and announcements are committed after the new page exists so navigation remains usable beyond visual DOM replacement.

## In this chapter

- HistoryState stores SDSPA page and UI state and supports push/replace/pop behavior.
- FocusScrollManager captures UI state before navigation and restores it after commit.
- Destination focus policies can target a selector, autofocus, and announce.
- Anchor restoration and top-on-navigate behavior are configurable.

## Canonical example

```js
static focus = { restore: true, target: '#docs-article', announce: true };
static scroll = { preserve: false, restore: true, topOnNavigate: true, anchor: true };
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Scroll, Focus, History, Anchors, and Accessibility describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Regions, Head Reconciliation, DOM Commit, Morphing, and Rollback](/docs/1.x/sdspa/lifecycle/regions-and-dom)
- [Cache, Prefetch, Hydration, and Transitions](/docs/1.x/sdspa/lifecycle/cache-prefetch-hydration-transitions)
- [Reactive Integration](/docs/1.x/sdspa/integrations/reactive)
- [Live Integration](/docs/1.x/sdspa/integrations/live)

## Source authority

- `resources/assets/js/sdspa/client/HistoryState.js`
- `resources/assets/js/sdspa/dom/FocusScrollManager.js`
