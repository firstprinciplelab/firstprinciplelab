# RawNode CSS Fabric Enterprise v2

## Architecture

RawNode CSS has four cooperating planes:

1. **Language/compile plane** — structural CSS scanning, safe scoping, minification, worker-thread offload.
2. **Design plane** — tokens, themes, recipes, compound variants, atomic rule deduplication.
3. **Delivery plane** — SSR collection, dependency graph, critical planning, backpressure-aware streaming, manifests and hot updates.
4. **Browser plane** — fine-grained CSS-variable reactivity, constructable stylesheets, environment/container signals, motion, cross-tab themes and lifecycle ownership.

It does not require a build step and does not claim rendering or navigation ownership from View, Live, Reactive, or SDSPA.

## Dependency graph

Every registered sheet becomes `sheet:<id>`. When a style is owned by a View/page/component, the manager creates `owner:<owner>` and links it to the sheet. Explicit dependencies are linked from the sheet to arbitrary graph nodes. Critical CSS is then a transitive closure rather than a hard-coded list.

## Recipes and atomic CSS

Recipes resolve base styles, variants, slots, defaults and compound variants into deterministic atomic classes. The atomic compiler hashes the semantic declaration context, so identical declarations are deduplicated globally.

Token references in style objects may use `$token.path` and are compiled to the registry's native CSS variable reference.

## Critical and streaming SSR

`css.criticalFor(roots)` resolves all sheets required by the provided owner/dependency roots. `css.flushCritical(writer, roots)` writes style tags once and honors Node stream backpressure by waiting for `drain` when required.

## Analysis

`CssRuleIndex` builds selector/declaration indexes without executing CSS. `SpecificityAnalyzer` computes specificity including `:where()`, `:is()`, `:not()` and `:has()` behavior. `CascadeInspector` ranks candidate declarations by importance, origin, layer, specificity and source order. `UnusedStyleAnalyzer` distinguishes provably used/unused simple selectors from complex selectors that require runtime evidence.

## Themes

Server theme state can be persisted through RawNode Cache and distributed through Events, Redis Pub/Sub and a realtime service when those capabilities are available. Distribution envelopes have namespaces, revisions, hashes, optional TTLs and optional HMAC signatures.

The browser `ThemeController` applies theme attributes and variables, persists to localStorage, synchronizes across tabs using BroadcastChannel/storage, and can attach to a RawNode realtime emitter.

## Deployment manifests

The v2 manifest records sheet hashes/bytes/ownership/dependencies plus tokens, themes, recipes, atomic rules and the dependency graph. `css:manifest --write` persists it atomically. `--verify` validates integrity and drift against the current runtime.

Production remains compatibility-first: manifest enforcement is opt-in unless the `strict` CSS profile is selected.

## Hot CSS

Development hot reload uses Node's native `fs.watch`. It validates realpaths against the application root, enforces byte ceilings, recompiles with the canonical compiler, then dispatches `css:hot:update`. The browser `HotCssClient` can apply those updates without reloading the document.

## View and DOMX

View receives additive helpers plus `ViewStyleCompiler`. If View exposes `registerStyleCompiler()` or `setStyleCompiler()`, RawNode CSS uses that extension point; otherwise it exposes `view.cssCompiler` without replacing core rendering.

The browser DOMX plugin adds CSS, theme, container-query and motion helpers through DOMX's existing plugin system.

## Studio

Server Studio exposes snapshots, sheet analysis, dependencies/dependents, critical plans, cascade analysis, unused-style reports, recipe inspection and manifest diffs. Browser Studio adds `rawnode-css-studio`, a zero-dependency custom element backed by the live style registry.
