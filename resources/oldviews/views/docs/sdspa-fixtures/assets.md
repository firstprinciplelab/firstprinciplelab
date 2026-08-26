---
title: SDSPA Asset Acceptance Fixture
description: Verifies Markdown enhancement, styles, classic scripts, ESM modules, and images.
section: framework
docPath: sdspa-fixtures/assets
styles: [/assets/css/sdspa-fixture.css]
scripts: [/assets/js/sdspa-fixtures/classic-script.js]
modules: [/assets/js/sdspa-fixtures/page-module.js]
preloads: [/assets/css/sdspa-fixture.css]
modulePreloads: [/assets/js/sdspa-fixtures/page-module.js]
pageModules: acceptance-fixture
toc: true
---

# SDSPA Asset Acceptance Fixture

<div id="sdspa-acceptance-fixture">
This element receives page-specific CSS and a page-module mount marker.
</div>

<div
  id="sdspa-critical-background"
  data-rn-critical-background
  style="width:32px;height:32px;background-image:url('/assets/img/favicon/favicon.ico');background-size:cover;"
  aria-label="Critical background fixture"
></div>

## Markdown Table

| Asset | Expected state |
|---|---|
| Stylesheet | Loaded before ready |
| Classic script | Executed once per navigation |
| ESM module | Mounted once per navigation |
| Image | Decoded or reported |

## Code Block

```js
export async function mount(context) {
  context.target.dataset.ready = 'true';
}
```

## Critical Image

<img
  src="/assets/img/favicon/favicon.ico"
  alt="RawNode fixture"
  width="32"
  height="32"
  data-rn-critical
/>
