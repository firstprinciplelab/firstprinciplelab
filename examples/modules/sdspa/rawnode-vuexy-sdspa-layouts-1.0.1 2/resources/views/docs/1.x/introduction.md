---
title: RawNode Documentation
description: Official RawNode framework documentation.
---

# RawNode Documentation

Welcome to RawNode, the zero-dependency framework ecosystem built on primitive Node.js.

## Start here

This documentation layout is powered by RawNode View, Markdown, Vuexy, and RawNode SDSPA.

## Navigate without refresh

Use the sidebar to move between documentation sections. The layout shell persists, while the server remains authoritative for the page HTML, assets, modules, focus, scroll, and history.

```js
Router.sdspa('/docs/:version/:module', DocsController.show, {
  layout: 'layouts.docs',
  target: '#app',
  layoutTarget: '#rn-docs-layout',
});
```
