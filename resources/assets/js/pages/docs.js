'use strict';

const REGISTRY_KEY = '__rawnodeSdspaPageModules';
const MODULE_NAME = '/assets/js/pages/docs.js';

function linksFor(input) {
  const scope = input?.closest?.('[data-rn-docs-search]') || input?.ownerDocument || document;
  return Array.from(scope.querySelectorAll?.('[data-rn-docs-search-results] a') || []);
}

export function mount(context = {}) {
  const root = context.root || context.target || document;
  const controller = new AbortController();
  let activeIndex = -1;

  root.addEventListener('keydown', (event) => {
    const input = event.target?.closest?.('[data-rn-docs-search-input]');
    if (!input || !['ArrowDown', 'ArrowUp', 'Escape', 'Enter'].includes(event.key)) return;
    const links = linksFor(input);
    if (!links.length) return;

    if (event.key === 'Escape') {
      activeIndex = -1;
      input.focus();
      return;
    }
    if (event.key === 'Enter' && activeIndex >= 0) {
      links[activeIndex]?.click?.();
      return;
    }

    event.preventDefault();
    activeIndex = event.key === 'ArrowDown'
      ? (activeIndex + 1) % links.length
      : (activeIndex <= 0 ? links.length - 1 : activeIndex - 1);
    links[activeIndex]?.focus?.();
  }, { signal: controller.signal });

  return () => controller.abort();
}

export function unmount() {}

export const pageModule = Object.freeze({ mount, unmount });

// Initial full-page loads execute module scripts natively before or alongside
// the SDSPA runtime. Register in the same canonical registry SDSPA consumes so
// the initial page and later navigation share one lifecycle owner.
const RawNode = (globalThis.RawNode = globalThis.RawNode || {});
if (!(RawNode[REGISTRY_KEY] instanceof Map)) RawNode[REGISTRY_KEY] = new Map();
RawNode[REGISTRY_KEY].set(MODULE_NAME, pageModule);
RawNode.sdspa?.registerPageModule?.(MODULE_NAME, pageModule);

export default pageModule;
