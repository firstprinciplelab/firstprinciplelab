---
title: Markdown-backed Live Components
toc: true
tocDepth: 3
---

# Markdown-backed Live Components

RawNode View owns Markdown resolution, front matter, interpolation, parsing, security, TOC generation, extensions, View components, docs layouts, caches, manifests, and profiling.

RawNode Live owns component state, explicit actions, signed snapshots, action rerenders, nested Live children, targeted updates, full-page rendering, and SDSPA coordination.

## Descriptor

```js
static view = {
  name: 'live.markdown-counter',
  format: 'markdown',
  trust: 'application',
  options: { toc: false, components: true },
};
```

## Security

Use `application` only for repository-owned Markdown. Tenant and untrusted profiles disable executable embedded components. The physical realtime connection remains owned by RawSocketClient.
