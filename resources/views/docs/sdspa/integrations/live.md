---
title: RawNode SDSPA — Live Integration
description: Host RawNode Live components inside SDSPA shells while preserving one navigation authority
docPath: sdspa/integrations/live
docsSection: sdspa
tocDepth: 4
chapter: 41
group: integrations
keywords: live, integration, components
---

# Live Integration

Live integration mounts server-stateful components inside an SDSPA-owned page without allowing Live to become a competing page router.

## In this chapter

- SDSPA owns page navigation and layout persistence.
- Live owns component actions, state, snapshots, rooms, broadcasts, and component patches.
- The integration waits for the Live runtime within configured timeouts.
- Live navigation interception must remain subordinate or disabled when SDSPA is active.

## Canonical example

```js
Router.liveSpa('/docs/counter', Counter, {
  layout: 'layouts.live.docs',
  target: '#app',
  layoutTarget: '#rn-docs-layout',
});
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Live Integration describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Scroll, Focus, History, Anchors, and Accessibility](/docs/1.x/sdspa/lifecycle/history-focus-scroll-accessibility)
- [Reactive Integration](/docs/1.x/sdspa/integrations/reactive)
- [Editor Integration](/docs/1.x/sdspa/integrations/editor)
- [Custom Integrations and Integration Ownership](/docs/1.x/sdspa/integrations/custom)

## Source authority

- `src/sdspa/server/SdspaLiveAdapter.js`
- `resources/assets/js/sdspa/app/integrations/live-sdspa-integration.js`
- `resources/assets/js/live.js`
