---
title: Markdown-backed Live Views
description: Render Live component views through RawNode View Markdown.
toc: true
tocDepth: 3
---

# Markdown-backed Live Views

RawNode Live uses a view descriptor to select RNV, Markdown, or docs-oriented Markdown. RawNode View remains the only Markdown parser.

```js
static view = {
  name: 'docs.live.interactive-example',
  format: 'docs',
  trust: 'application',
  options: {
    toc: true,
    components: true,
    pageModules: ['/assets/js/docs/index.js'],
  },
};
```

## Trust profiles

Application-trusted Markdown may render allowlisted View and Live components. Tenant and untrusted content use narrower policies and cannot select arbitrary modules or filesystem paths.
