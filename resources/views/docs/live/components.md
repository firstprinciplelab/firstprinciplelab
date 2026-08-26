---
title: Live Components
description: State, props, nested trees, lifecycle, and rendering.
toc: true
tocDepth: 3
---

# Live Components

A Live component is a long-lived, keyed server component with authoritative state and an explicit browser-callable action surface.

## Typed props

```js
static props = {
  message: prop('string').required().maxBytes(512),
  accent: prop('string').default('indigo'),
};
```

## Lifecycle

```text
mount → boot
hydrate → hydrated
propsUpdating → propsUpdated
beforeAction → action → afterAction
beforeRender → rendering → rendered
dehydrate → dehydrateHook
unmount → dispose → destroy
```

Stable child keys preserve local state across parent rerenders. Changed props run the prop reconciliation lifecycle without recreating the child.
