'use strict';

/**
 * Applies the stored RawNode documentation theme before the page paints.
 * This file intentionally has no dependencies and must be loaded synchronously
 * in <head> before the main stylesheets.
 */
(() => {
  const root = document.documentElement;
  const allowed = new Set(['light', 'dark', 'system']);
  const template = root.getAttribute('data-template') || 'vertical-menu-template';
  const vuexyKey = `templateCustomizer-${template}--Theme`;
  const docsKey = 'rawnode-docs-theme';

  let preference = null;

  try {
    preference = localStorage.getItem(docsKey) || localStorage.getItem(vuexyKey);
  } catch {
    // Storage can be unavailable in privacy-restricted contexts.
  }

  if (!allowed.has(preference)) {
    preference = root.getAttribute('data-theme-preference') || root.getAttribute('data-bs-theme') || 'dark';
  }

  if (!allowed.has(preference)) preference = 'dark';

  const resolved = preference === 'system'
    ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : preference;

  root.setAttribute('data-bs-theme', resolved);
  root.setAttribute('data-theme-preference', preference);
})();
