# RawNode CSS Fabric v3 Architecture

RawNode CSS v3 keeps native CSS as the rendering language while adding a zero-dependency control plane for compilation, reactivity, design systems, visual inspection, coverage/profiling, lifecycle transitions, SSR, and production optimization.

## Architecture

```text
Authoring / View / Recipes / Raw CSS
              |
              v
        Canonical Compiler
              |
      +-------+--------+
      |                |
  Dependency Graph  Design System
      |                |
 Critical CSS      Tokens / Themes
      |          Recipes / Atomic
      +-------+--------+
              |
       Browser Runtime
              |
  CSSOM / Variables / Motion
              |
       Visual CSS Studio
     /       |       |      \
 Cascade  Coverage  Profile  Design
```

## Visual Studio

The browser runtime exports `CssStudioRuntime` and `<rawnode-css-studio>`. The Studio can:

- pick an element directly from the page;
- trace a chosen CSS property through matching accessible stylesheets;
- show selector specificity, `!important`, source order, stylesheet, and layer metadata;
- display the browser-computed final value;
- trace nested `var(--token)` chains through `getComputedStyle()`;
- scan used / unused / unknown selectors cooperatively;
- profile RawNode CSS scheduler flush duration and write pressure;
- observe long tasks and layout-shift entries when the browser supports them;
- live-edit design tokens without changing application source;
- inspect the active style registry and owners.

Studio is intentionally disabled by production compatibility profiles unless explicitly enabled.

## Cascade tracing

```js
import { BrowserCascadeTracer } from '#rawnode-css';

const tracer = new BrowserCascadeTracer();
const result = tracer.trace(document.querySelector('.button'), 'background-color');
```

`result` includes matching declarations, the browser-computed value, the strongest candidate the tracer can infer, inaccessible cross-origin stylesheets, and custom-property resolution chains. When cascade layers or custom properties make static winner inference incomplete, the tracer reports reduced confidence instead of pretending certainty.

## Coverage

```js
import { CssCoverageProfiler } from '#rawnode-css';

const coverage = new CssCoverageProfiler({ budgetMs: 6 });
const oneScan = await coverage.scan();

await coverage.startSession();
// exercise the application, navigate SDSPA pages, update Live components...
const session = coverage.stopSession();
```

Coverage classification is conservative:

- `used`: a selector is observed matching the current DOM;
- `unused`: a selector is simple enough to prove it has no match;
- `unknown`: dynamic pseudo states, unsupported selectors, or inaccessible stylesheets prevent a safe conclusion.

This same distinction is used by the production optimizer. Unknown rules are never pruned as unused.

## Runtime profiling

`StyleScheduler` now exposes `subscribeStyleScheduler(listener)`. Every coalesced style flush produces timing evidence. `CssRuntimeProfiler` aggregates:

- flush count;
- writes/jobs;
- p50/p95/p99 flush duration;
- maximum queue depth;
- computed-style sample cost;
- browser long tasks;
- layout-shift observations.

## Design-system authoring

Server:

```js
const css = app.css();

const preview = css.designSystem.preview({
  tokens: {
    color: { brand: '#635bff' },
    spacing: { md: '1rem' },
  },
  themes: {
    dark: { values: { color: { brand: '#9b8cff' } } },
  },
  recipes: {
    button: {
      base: { padding: '$spacing.md', color: '$color.brand' },
    },
  },
});
```

The preview uses isolated token/theme/recipe registries, so authoring does not mutate the live application registries. `validate()`, `diff()`, `export()`, and atomic `write()` are provided as well.

Browser `DesignSystemWorkbench` provides reversible token preview with undo/redo history.

## View-native scoped CSS

When RawNode View is available, v3 registers:

- `@cssscope`
- `@endcssscope`
- `@cssglobal`

Example:

```rnv
@cssscope('account-card', `
  .card {
    display: grid;
    gap: var(--rn-spacing-md);
  }
`)
  <section class="card">
    {{ user.name }}
  </section>
@endcssscope
```

`@cssscope`:

1. compiles through the canonical RawNode CSS compiler;
2. creates a deterministic scope id;
3. registers the sheet with owner `view:<id>`;
4. adds it to SSR collection/critical-CSS planning;
5. emits a scoped `<style>` and scope wrapper.

Global View CSS uses `@cssglobal(id, css, options)`.

The integration uses RawNode View's runtime directive registry rather than replacing View's renderer.

## SDSPA transitions

SDSPA's browser EventBus supplies `waitUntil()` for `sdspa:page:leaving`. RawNode CSS can therefore make the leave transition part of the actual navigation transaction:

```text
page:leaving
    |
    +--> CSS leave transition
    |       |
    |       +--> waitUntil(animation.finished)
    |
DOM commit
    |
page:activating
    |
    +--> CSS enter transition
```

This avoids arbitrary timeouts and preserves SDSPA as the sole navigation authority.

## Live transitions

Live already emits `raw:updated` after its morph/replacement path. The transition coordinator listens to that event and can run an `update` transition on the updated component. A component can select a named transition with:

```html
<div raw-live data-rn-css-transition="live-update">...</div>
```

## Production build optimization

`CssBuildOptimizer` operates only on registered canonical sheets. It can:

- minify through `CssCompiler`;
- eliminate exact duplicate rules in equivalent parent at-rule context;
- omit duplicate identical sheets;
- optionally prune rules that `UnusedStyleAnalyzer` can prove unused;
- preserve unknown/dynamic selectors;
- split output by critical/non-critical and media context;
- emit deterministic content hashes.

`CssProductionBuilder` writes content-hashed files and `css-build.json` atomically.

```bash
node raw css:build
node raw css:build --write
```

Pruning is intentionally opt-in. Production teams should feed usage evidence from representative browser coverage before enabling it.

## New server bindings

```text
css.coverage
css.profiling
css.design
css.optimizer
css.builder
```

## New console commands

```text
css:coverage
css:profile
css:design
css:build
```

All v1/v2 commands remain available.

## Upgrade safety

The v3 installer stores SHA-256 baselines for v1 and v2 overlay files. A file is automatically upgraded only when its current hash matches a known managed baseline or the v3 target. Local edits remain conflicts. Rollback restores exact pre-v3 files.

## Design-system schema contracts

Authoring documents may declare token contracts under `schema.tokens` (or compatibility alias `contracts.tokens`). Glob patterns support `*` for one token segment and `**` for deeper families. Validation is part of `css.designSystem.validate()` and therefore also runs before isolated preview.

```js
const document = {
  schema: {
    tokens: {
      'color.*': { type: 'color', required: true },
      'spacing.*': 'dimension',
      'motion.**': 'duration',
    },
  },
  tokens: {
    color: { brand: '#635bff' },
    spacing: { md: '1rem' },
    motion: { fast: '120ms' },
  },
};

const report = app.css().designSystem.validate(document);
```

The CLI can validate a JSON design document directly:

```text
node raw css:design resources/design-system/rawnode-css.json --validate
```

## Release-time prewarming

`CssPrewarmManager` discovers `.css` assets before production bundle planning and compiles them with bounded concurrency through `styleAsync()`. This means large sources can use the existing worker pool and prewarmed assets become canonical sheets with `asset:<relative-path>` ownership.

```text
node raw css:prewarm
node raw css:build --prewarm --write
```

Relevant configuration:

```text
CSS_BUILD_PREWARM_PATHS=resources/css,resources/styles
CSS_BUILD_PREWARM_CONCURRENCY=4
CSS_BUILD_PREWARM_MAX_FILES=10000
```

Prewarm enforces application-root and realpath confinement, a maximum discovered-file count, per-source byte ceilings, and bounded concurrency.
