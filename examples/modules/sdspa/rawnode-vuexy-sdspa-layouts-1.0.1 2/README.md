# RawNode Vuexy SDSPA Layout Pack 1.0.1

Production-oriented Vuexy-derived RawNode layout family for the official RawNode documentation site.

This package converts the uploaded Vuexy `index.rnv` dashboard shell into reusable RawNode layouts:

```text
resources/views/layouts/app.rnv
resources/views/layouts/sdspa.rnv
resources/views/layouts/docs.rnv
resources/views/layouts/live/app.rnv
resources/views/layouts/live/spa.rnv
resources/views/layouts/live/sdspa.rnv
resources/views/layouts/live/docs.rnv
```

It also includes shared Vuexy partials, a recursive documentation navigation service, a Docs controller, route examples, and browser page modules for Vuexy shell activation and documentation behavior.

## Install

Preview:

```bash
node install.mjs --root=/absolute/path/to/rawnode
```

Apply:

```bash
node install.mjs --root=/absolute/path/to/rawnode --apply
```

For your local project:

```bash
node install.mjs \
  --root="/Users/ericsonweah/Sites/projects/javascript/node/rawnode/www.rawnode.org"
```

Then:

```bash
node install.mjs \
  --root="/Users/ericsonweah/Sites/projects/javascript/node/rawnode/www.rawnode.org" \
  --apply
```

The installer is additive by default and refuses to overwrite existing files unless `--force` is used.

## Required public asset convention

The uploaded Vuexy template used relative `../../assets/...` paths. These layouts use RawNode/public-root paths:

```text
/assets/vendor/...
/assets/css/...
/assets/js/...
/assets/img/...
```

So your licensed Vuexy assets should live under:

```text
public/assets/
```

or be served by your existing RawNode static assets layer at `/assets/`.

## SDSPA layout rules

- `#rn-layout` is the persistent shell target.
- `#app` is the page outlet.
- `#layout-menu`, `#layout-navbar`, `#page-toolbar`, and `#docs-toc` are stable/named regions.
- Core Vuexy assets are marked with `data-rn-core` and stable `data-rn-asset` IDs.
- Page-specific behavior belongs in SDSPA page modules, not inline scripts.
- Markdown documentation pages should render through `res.docs()` and use `layouts.docs`.

## Dynamic deeply nested docs menus

Use `app/Services/Docs/DocsNavigation.js`. It renders arbitrary-depth menu trees safely on the server and marks the active branch open.

Example URLs supported by the sample tree:

```text
/docs/1.x/rawmongo
/docs/1.x/rawmongo/model
/docs/1.x/rawmongo/collection
/docs/1.x/rawmongo/query-builder
/docs/1.x/rawmongo/relationships
```

## Included browser modules

```text
resources/assets/js/rawnode-vuexy-shell.js
resources/assets/js/docs/page.js
```

`rawnode-vuexy-shell.js` does **not** create another router. It only reactivates Vuexy shell behavior and active menu state after SDSPA emits navigation readiness.


## 1.0.1 route bootstrap correction

Version 1.0.1 corrects the `routes/docs.js` import contract. RawNode's `#Router` facade exposes the named `Router` export, so route files must use:

```js
import { Router } from '#Router';
```

The verifier now checks this live ESM contract rather than relying only on syntax parsing. The docs version root (`/docs/:version`) also redirects to that version's introduction page.
