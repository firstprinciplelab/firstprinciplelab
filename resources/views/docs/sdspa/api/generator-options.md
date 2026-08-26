---
title: RawNode SDSPA API Reference — Generator Options
description: Complete generator option reference.
docPath: sdspa/api/generator-options
docsSection: sdspa-api
tocDepth: 4
group: studio
keywords: api, generator options
---

# Generator Options

This reference documents the current source contract for **Generator Options**.

## `make:sdspa-page`
```text
make:sdspa-page {name} {--id=} {--path=} {--view=} {--title=} {--layout=} {--target=} {--layout-target=} {--format=} {--markdown} {--docs} {--without-module} {--module-specifier=} {--story} {--test} {--all} {--dry-run} {--diff} {--force}
```

Use `--dry-run --diff` before generation and `--without-module` for pages that need no page-specific JavaScript. Recursive names are resolved by the current artifact-path compiler.

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [Browser Runtime API](/docs/1.x/sdspa/api/browser-runtime)
- [Studio Commands](/docs/1.x/sdspa/api/studio-commands)
