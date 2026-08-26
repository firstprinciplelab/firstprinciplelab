# RawNode CSS Fabric examples

## Browser: fine-grained reactive CSS

```js
import { signal } from '#reactivity';
import { css } from '#rawnode-css';

const accent = signal('#635bff');
const radius = signal('14px');

const styles = css({ id: 'demo-card', scope: true })`
  .card {
    background: ${accent};
    border-radius: ${radius};
    padding: 1rem;
  }
`;

const card = document.querySelector('.card');
styles.applyScope(card);
// Only CSS custom properties change when accent/radius update.
accent.set('#00a67e');
```

## Browser: design tokens and themes

```js
import { createTokens } from '#rawnode-css';

const design = createTokens({ prefix: 'rn' })
  .defineMany({
    color: { primary: '#635bff', surface: '#ffffff' },
    radius: { card: '16px' },
  })
  .theme('dark', {
    color: { primary: '#9f8cff', surface: '#111827' },
  });

design.applyTheme('dark');
```

## Server: compiler + SSR collection

```js
const css = app.css();

css.tokens.defineMany({
  color: { primary: '#635bff', danger: '#dc2626' },
  space: { md: '1rem' },
});

css.themes.define('dark', {
  color: { primary: '#9f8cff' },
});

const sheet = css.style('account-card', `
  .card { color: var(--rn-color-primary); }
`, { scoped: true, critical: true });

const html = css.ssr.render({ critical: true, nonce: request.cspNonce });
```

## Lifecycle-owned styles for SDSPA / View / Live

```js
import { createCssLifecycleOwner } from '#rawnode-css';

const pageCss = createCssLifecycleOwner(`page:${navigationId}`);
const style = pageCss.style`
  .panel { opacity: 1; }
`;

// page cleanup
pageCss.dispose();
```
