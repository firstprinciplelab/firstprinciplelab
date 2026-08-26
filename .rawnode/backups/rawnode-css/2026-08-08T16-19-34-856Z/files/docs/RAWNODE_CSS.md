# RawNode CSS Fabric v1.0.0

RawNode CSS is a zero-dependency CSS compiler, design-token and theme registry, SSR collector, reactive browser styling runtime, native motion/environment layer, observability surface, and Studio foundation.

## Compatibility contract

- Existing `#css -> /assets/js/reactive/libs/css.js` remains unchanged.
- `#rawnode-css` is the new platform entry.
- The installer uses the already-reserved `#rawnode-css` import-map entries when present and only patches them when absent.
- No existing Reactive, View, Live, SDSPA, or DOMX file is replaced.
- The app provider shim is additive and auto-discoverable from `app/Providers`.

## Runtime model

Dynamic interpolations inside declaration values are compiled to CSS custom-property slots. Reactive effects update only those properties. Structural interpolations (selectors, at-rule conditions, entire rule fragments) use bounded stylesheet replacement and can be disabled in production/strict profiles.

## Browser entry

```js
import cssRuntime, { css, createTokens, media, animate } from '#rawnode-css';
```

## Server bindings

- `css`
- `css.manager`
- `css.config`
- `css.compiler`
- `css.tokens`
- `css.themes`
- `css.ssr`
- `css.metrics`
- `css.studio`

Application helpers:

- `app.css()`
- `app.cssTokens()`
- `app.cssThemes()`

## Console

- `node raw css:doctor`
- `node raw css:manifest`
- `node raw css:tokens`
- `node raw css:themes`
- `node raw css:metrics --prometheus`

## Profiles

`compat`, `enterprise`, `production`, and `strict` progressively tighten configuration, selector/value security, structural runtime reactivity, global scope escaping, mutation, Studio availability, and registry freezing.

## Lifecycle ownership

`createCssLifecycleOwner(owner)` groups browser styles under a stable owner and disposes them together. Integration adapters are included for RawNode View, Live, and SDSPA and do not claim navigation or rendering authority.

RawNode View also receives additive helpers when present: `css_token`, `css_var`, `css_theme`, and `css_tokens`.

## Non-blocking compilation

`style()` is the synchronous cold/boot-path compiler. `styleAsync()` uses the native bounded `worker_threads` compiler pool above `CSS_WORKER_THRESHOLD_BYTES` (64 KiB by default) when workers are enabled. Production enables workers by default; the pool is lazy and owns no listener/socket lifecycle.
