'use strict';

/** Additive integration only: never takes rendering or navigation ownership from RawNode View. */
export function installViewCssIntegration(view, css) {
  if (!view || !css) return { installed: false, dispose() {} };
  const installed = [];
  const helper = (name, fn) => {
    try { if (typeof view.helper === 'function') { view.helper(name, fn); installed.push(name); return true; } } catch {}
    return false;
  };
  helper('css_token', (name, fallback = null) => css.tokens.ref(name, fallback));
  helper('css_var', (name, fallback = null) => css.tokens.ref(name, fallback));
  helper('css_theme', (name) => css.themeCss(name));
  helper('css_tokens', (selector = null) => css.tokenCss(selector || css.configuration.get('rootSelector')));
  return Object.freeze({ installed: installed.length > 0, helpers: Object.freeze(installed), dispose() {} });
}
export default installViewCssIntegration;
