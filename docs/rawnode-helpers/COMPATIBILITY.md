# RawNode Helper Fabric Compatibility Contract

Version 1.0 is additive. It does not remove or rename current RawNode View helpers, Application methods, service bindings, provider APIs, browser `#helpers` aliases, or domain-module behavior.

## Stable v1 contracts

- ESM package subpaths declared by `package.json`
- helper kinds, scopes, targets, side-effect values, and cache-policy names
- helper definition metadata and manifest schema version 1
- exact sync/async declaration behavior
- Foundation invocation-storage symbol
- application bindings under `helper.*` and aliases under `helpers.*`
- provider lifecycle phases: register, init, boot, teardown
- contributor tag `helper.contributor`
- profiles: `compat`, `enterprise`, `production`, `strict`, and `test`
- additive View behavior with exact descriptor restoration
- global injection disabled by default
- browser/worker exposure through an explicit universal subset

## Profile migration behavior

`compat` preserves the first admitted collision and permits late registration. `enterprise` rejects collisions and validates dependencies. `production` adds strict context and freezes after compilation. `strict` additionally validates required capabilities and disables implicit single-runtime fallback. `test` allows deterministic replacement.

## Cache compatibility

Argumentless helpers may use their declared cache policy directly. Argumented helpers require an explicit deterministic `cacheKey`; otherwise they bypass caching. This is a safety contract, not an optimization accident.

## Future evolution

A future release that changes one of these semantics must provide one or more of:

- a compatibility profile;
- deprecation metadata and a migration window;
- a distinct helper name or package subpath;
- a major version.
