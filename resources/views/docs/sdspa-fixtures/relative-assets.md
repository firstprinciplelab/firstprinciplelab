---
title: SDSPA Relative Asset Fixture
description: Verifies destination-relative URL normalization.
section: framework
docPath: sdspa-fixtures/relative-assets
styles: [../../../assets/css/sdspa-fixture.css]
scripts: [../../../assets/js/sdspa-fixtures/classic-script.js]
modules: [../../../assets/js/sdspa-fixtures/page-module.js]
pageModules: acceptance-fixture
toc: true
---

# Relative Asset Fixture

<div id="sdspa-acceptance-fixture">
Relative styles and scripts must resolve against the destination URL.
</div>

| Relative asset | Expected |
|---|---|
| CSS | Resolved to `/assets/css/sdspa-fixture.css` |
| Classic script | Executed |
| Module | Mounted |

<img
  src="../../../assets/img/favicon/favicon.ico"
  alt="Relative RawNode fixture"
  width="32"
  height="32"
  data-rn-critical
/>
