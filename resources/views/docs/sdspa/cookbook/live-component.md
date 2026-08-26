---
title: RawNode SDSPA Cookbook — Live Component
description: Host a Live component inside an SDSPA shell.
docPath: sdspa/cookbook/live-component
docsSection: sdspa-cookbook
tocDepth: 4
group: integrations
keywords: cookbook, live component
---

# Live Component

Embed a stateful Live component in a persistent SDSPA shell.

## Result

This recipe produces a working **Live Component** using the canonical server and browser runtime.

## Steps

1. Use `Router.liveSpa()` for a Live destination.
2. Keep the Live component root inside the SDSPA page target.
3. Let SDSPA own page navigation and Live own component actions.
4. Test reconnect, action cancellation, and page deactivation.

## Implementation

```js
Router.liveSpa('/counter', Counter, {
  layout: 'layouts.live.app',
  target: '#app',
  layoutTarget: '#rn-layout',
});
```

## Verification

- Open the destination directly and confirm a complete document response.
- Navigate from another compatible page and confirm no manual refresh is required.
- Inspect `RawNode.sdspa.status()` and ensure the current page, assets, integrations, and state machine report the expected result.
- Run the relevant Studio validation and doctor commands before committing the recipe to production.

## Failure behavior

Required asset, module, region, security, or protocol failures must reject the navigation or trigger the configured hard-navigation fallback. The recipe must never leave a partially activated page marked ready.

## Related documentation

- [Authenticated SDSPA Area](/docs/1.x/sdspa/cookbook/authenticated-area)
- [Reactive Island](/docs/1.x/sdspa/cookbook/reactive-island)
- [Editor Workspace](/docs/1.x/sdspa/cookbook/editor-workspace)
- [Nested Documentation Application](/docs/1.x/sdspa/cookbook/nested-documentation)
