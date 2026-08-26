---
title: Enterprise Documentation Layout
description: Demonstrates the upgraded Vuexy-powered RawNode documentation shell.
section: framework
category: Documentation
version: 1.x
updatedAt: 2026-07-19
tags: [documentation, view, markdown, sdspa]
toc: true
tocDepth: 3
sourceFile: resources/views/docs/example.md
---

# Enterprise Documentation Layout

This Markdown document is rendered through `res.docs()` and the upgraded
`layouts/docs.rnv` shell.

## Documentation intelligence

The layout combines Vuexy's modern application shell with RawNode's existing
Markdown, navigation, SDSPA, and documentation metadata systems.

> [!NOTE]
> The browser runtime converts this Markdown blockquote into a documentation
> callout automatically.

### Code blocks

```js file="routes/web.js" picker 
Router.get('/docs/example', (req, res) => {
  return res.docs('docs.example', {
    docsVersion: '1.x',
  });
});
```

### Wide tables

| Capability | Source | Result |
| --- | --- | --- |
| Layout | Vuexy | Responsive shell |
| Content | Markdown | Author-friendly pages |
| Navigation | RawNode Docs resolver | Section-aware sidebar |
| Navigation enhancement | SDSPA | Fast progressive transitions |

## Reading modes

Use the layout control in the navbar to switch among Normal, Focus, Reference,
and Navigation modes. Individual navigation, header, and page-tool visibility
preferences are persisted in local storage.

## Page actions

The article toolbar supports copying the page URL, viewing Markdown, editing
source, printing, and toggling documentation regions.
