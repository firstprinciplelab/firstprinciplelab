# Migration Guide

## Goal

Move application-owned shell infrastructure into one application and one shell definition without breaking existing routes.

## Stage 1 — Install without changing routes

```bash
node install.mjs --root=/absolute/path/to/rawnode
node install.mjs --root=/absolute/path/to/rawnode --apply
```

Existing `Router.sdspa()`, `Router.spa()`, and `Router.liveSpa()` declarations remain valid.

## Stage 2 — Explain the current route

```bash
node raw sdspa:explain /app/sdspa/overview
```

Record the current layout, targets, build identity, morph, scroll, cache, assets, modules, and security values.

## Stage 3 — Define the application and shell

Create an `SdspaApplicationDefinition` for shared middleware, data, menu, authorization, and defaults. Create an `SdspaShellDefinition` for layout identity, targets, build, assets, and shell defaults.

## Stage 4 — Remove route repetition

Before:

```js
Router.sdspa('/app/overview', 'app.overview', {
  layout: APP_SHELL.layout,
  target: APP_SHELL.target,
  layoutTarget: APP_SHELL.layoutTarget,
  layoutVersion: APP_SHELL.version,
  layoutKey: APP_SHELL.key,
  buildId: APP_SHELL.buildId,
  morph: true,
  preserveScroll: true,
  layoutData: requestLayoutData,
});
```

After:

```js
Router
  .sdspa('/app/overview', 'app.overview')
  .title('Overview')
  .name('app.overview');
```

## Stage 5 — Replace request helpers with page context

Move `requestPath(req)` and route-local menu generation into application/shell providers using:

```js
context.currentPath
context.routeName
context.params
context.user
context.tenant
context.urlFor()
context.routeIs()
```

## Stage 6 — Compile production manifest

```bash
node raw sdspa:compile
```

Production should load the manifest and avoid runtime filesystem discovery.

## Stage 7 — Verify equivalence

```bash
node raw sdspa:explain /app/overview
node raw sdspa:doctor
node raw serve
```

Compare the effective descriptor before deleting compatibility adapters.

## Rollback

```bash
node rollback.mjs --root=/absolute/path/to/rawnode
node rollback.mjs --root=/absolute/path/to/rawnode --apply
```
