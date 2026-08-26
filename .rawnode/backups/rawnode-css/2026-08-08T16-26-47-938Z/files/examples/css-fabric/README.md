# RawNode CSS Fabric v3 Examples

## 1. Visual Studio

```html
<rawnode-css-studio></rawnode-css-studio>
<script type="module">
  import '#rawnode-css';
</script>
```

Use **Pick element** to select a real application element, enter a property such as `color`, `background-color`, or `display`, then inspect matching declarations and the custom-property chain.

## 2. Browser cascade tracing

```js
import { BrowserCascadeTracer } from '#rawnode-css';

const button = document.querySelector('[data-save]');
const trace = new BrowserCascadeTracer().trace(button, 'background-color');
console.log(trace.computedValue, trace.matches, trace.variables);
```

## 3. CSS coverage session across SDSPA and Live updates

```js
import { CssCoverageProfiler } from '#rawnode-css';

const profiler = new CssCoverageProfiler();
await profiler.startSession();

// Navigate around the application and exercise interactive states.
// SDSPA ready events and Live raw:updated events trigger additional scans.

const report = profiler.stopSession();
console.table(report.summary);
```

## 4. Runtime CSS profiler

```js
import { CssRuntimeProfiler } from '#rawnode-css';

const profiler = new CssRuntimeProfiler().start();
// use the application...
console.log(profiler.snapshot());
profiler.stop();
```

## 5. Design-system server preview

```js
const css = app.css();

const preview = css.designSystem.preview({
  tokens: {
    color: {
      brand: '#635bff',
      surface: '#ffffff',
      text: '#14181f',
    },
    spacing: { sm: '.5rem', md: '1rem' },
  },
  themes: {
    dark: {
      values: {
        color: { surface: '#10151d', text: '#f5f7fa' },
      },
    },
  },
  recipes: {
    button: {
      base: {
        padding: '$spacing.sm',
        backgroundColor: '$color.brand',
      },
      variants: {
        size: {
          lg: { padding: '$spacing.md' },
        },
      },
    },
  },
});
```

## 6. Live design-token preview

```js
import { DesignSystemWorkbench } from '#rawnode-css';

const workbench = new DesignSystemWorkbench();
workbench.setToken('color.brand', '#ff3366');
workbench.setToken('radius.card', '18px');
workbench.undo();
workbench.redo();
```

## 7. RawNode View scoped CSS

```rnv
@cssscope('user-profile', `
  .profile {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: var(--rn-spacing-md);
  }

  @media (max-width: 700px) {
    .profile {
      grid-template-columns: 1fr;
    }
  }
`)
  <article class="profile">
    <img src="{{ user.avatar }}" alt="">
    <div>{{ user.name }}</div>
  </article>
@endcssscope
```

The `@media` selector remains correctly scoped because the canonical structural CSS compiler handles nested conditional at-rules.

## 8. View global CSS

```rnv
@cssglobal('docs-print', `
  @media print {
    .docs-sidebar { display: none; }
  }
`)
```

## 9. SDSPA transitions

```js
import { TransitionCoordinator, transitionRegistry } from '#rawnode-css';

transitionRegistry.register('docs-page', {
  enter: [
    { opacity: 0, transform: 'translateY(6px)' },
    { opacity: 1, transform: 'translateY(0)' },
  ],
  leave: [
    { opacity: 1 },
    { opacity: 0 },
  ],
  options: { duration: 160, easing: 'ease-out' },
});

new TransitionCoordinator({
  sdspa: true,
  live: true,
  defaultTransition: 'docs-page',
}).start();
```

Because SDSPA exposes `waitUntil()` during `sdspa:page:leaving`, the leave animation completes before DOM commit.

## 10. Live post-update transition

```html
<section raw-live data-rn-css-transition="live-update">
  ...
</section>
```

After Live emits `raw:updated`, RawNode CSS applies the registered `update` transition.

## 11. Production optimizer

```js
const css = app.css();

const plan = css.build({
  minify: true,
  pruneUnused: true,
  usageBySheet: {
    dashboard: {
      classes: ['dashboard', 'metric-card', 'chart'],
    },
  },
});

console.log(plan.savedPercent);
```

Only analyzer-proven unused selectors are removed. Complex/dynamic selectors remain.

## 12. Write content-hashed bundles

```js
const build = await app.css().writeBuild({
  outDir: 'public/build/rawnode-css',
  clean: true,
});

console.log(build.manifest.files);
```

Or:

```bash
node raw css:build --write
```

## 13. Design-system schema validation

```js
const report = app.css().designSystem.validate({
  schema: {
    tokens: {
      'color.*': { type: 'color', required: true },
      'spacing.*': 'dimension',
    },
  },
  tokens: {
    color: { brand: '#635bff' },
    spacing: { md: '1rem' },
  },
});

if (!report.ok) console.error(report.issues);
```

## 14. Prewarm then optimize

```js
const css = app.css();
await css.prewarmBuild({ paths: ['resources/css', 'resources/styles'] });
const release = await css.writeBuild({ useCoverage: true, clean: true });
```

CLI equivalent:

```bash
node raw css:build --prewarm --coverage --write
```
