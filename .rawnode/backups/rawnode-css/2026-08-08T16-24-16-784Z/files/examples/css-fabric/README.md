# RawNode CSS Fabric v2 examples

## 1. Tokens and themes

```js
const css = app.css();

css.tokens.defineMany({
  color: { brand: '#635bff', surface: '#ffffff', text: '#16181d' },
  radius: { sm: '6px', md: '10px' },
  space: { 2: '0.5rem', 4: '1rem' },
});

css.theme('dark', {
  color: { surface: '#0c111b', text: '#f7f9fc' },
});
```

## 2. Atomic utilities

```js
const utility = css.atomicStyle({
  display: 'grid',
  gap: '$space.4',
  '&:hover': { opacity: 0.92 },
  '@media (min-width: 64rem)': { gridTemplateColumns: '1fr 1fr' },
});

console.log(utility.className);
```

## 3. Recipes, slots, variants and compound variants

```js
css.defineRecipe('button', {
  slots: ['icon'],
  base: {
    root: { display: 'inline-flex', alignItems: 'center', borderRadius: '$radius.md' },
    icon: { width: 16, height: 16 },
  },
  variants: {
    size: {
      sm: { root: { padding: '6px 10px' } },
      lg: { root: { padding: '10px 16px' }, icon: { width: 20, height: 20 } },
    },
    tone: {
      primary: { root: { background: '$color.brand', color: 'white' } },
      quiet: { root: { background: 'transparent', color: '$color.text' } },
    },
  },
  defaultVariants: { size: 'sm', tone: 'primary' },
  compoundVariants: [
    { when: { size: 'lg', tone: 'primary' }, css: { root: { fontWeight: 700 } } },
  ],
});

const button = css.recipe('button', { size: 'lg' });
button.classes.root;
button.classes.icon;
```

## 4. View ownership and critical CSS

```js
css.style('dashboard-shell', `
  .dashboard { display: grid; gap: var(--rn-space-4); }
`, {
  owner: 'view:dashboard',
  critical: true,
});

const plan = css.criticalFor(['owner:view:dashboard']);
console.log(plan.bytes, plan.sheets.map((sheet) => sheet.id));
```

With a streaming HTTP response:

```js
await css.flushCritical(res, ['owner:view:dashboard'], { nonce: res.locals?.cspNonce });
```

## 5. Reactive browser CSS

```js
import { signal } from '#reactivity';
import { css } from '#rawnode-css';

const accent = signal('#635bff');

const style = css`
  .save-button {
    background: ${accent};
  }
`;

style.adopt();
```

The dynamic declaration becomes a CSS custom-property update; the stylesheet and component do not rerender.

## 6. Container queries as signals

```js
import { containerQuery } from '#rawnode-css';

const layout = containerQuery(document.querySelector('.workspace'), {
  compact: { maxWidth: 720 },
  wide: { minWidth: 1200 },
});

if (layout.matches('wide')) {
  // browser behavior can follow the same container state as CSS
}
```

## 7. Persistent cross-tab + realtime themes

```js
import { createThemeController } from '#rawnode-css';

const themes = createThemeController({
  storageKey: 'rawnode.theme',
  crossTab: true,
  persist: true,
});

themes.attachRealtime(window.RawNode?.live);
themes.apply('dark', { color: { brand: '#8b82ff' } });
```

Server-side tenant distribution:

```js
await app.css().publishTheme('tenant-brand', {
  color: { brand: '#8b82ff' },
}, {
  tenantId: tenant.id,
  revision: Date.now(),
  persist: true,
});
```

## 8. Motion timelines + optimistic operations

```js
import { timeline } from '#rawnode-css';

const motion = timeline()
  .add(panel, [{ opacity: 0 }, { opacity: 1 }], { duration: 140, at: 0 })
  .add(toolbar, [{ transform: 'translateY(-4px)' }, { transform: 'translateY(0)' }], { duration: 180, at: 0 });

await motion.play();
```

`MotionTimeline.optimistic()` can bind the same timeline to RawNode Live's optimistic manager and automatically reverse it during rollback.

## 9. DOMX

```js
import { installDomxCss } from '#rawnode-css/integrations/domx.js';

const uninstall = installDomxCss();
// domx.css, domx.theme, domx.containerQuery, domx.timeline
```

## 10. Studio and deployment gates

```bash
node raw css:doctor
node raw css:tokens
node raw css:themes
node raw css:recipes
node raw css:atomic
node raw css:graph
node raw css:analyze dashboard-shell
node raw css:manifest --write
node raw css:manifest --verify
node raw css:manifest --diff
node raw css:studio:snapshot
node raw css:metrics --prometheus
```

Browser Studio:

```html
<rawnode-css-studio></rawnode-css-studio>
```
