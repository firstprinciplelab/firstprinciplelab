'use strict';

import { enhanceCodeBlocks } from './code.js';
import { createViewDocsSearch } from './search.js';
import { createTocObserver } from './toc.js';
import { createViewDocsDiagnostics } from './diagnostics.js';

const STATE = new WeakMap();

function listen(scope, target, type, listener, options) {
  if (!target?.addEventListener) return () => {};
  if (scope?.listen) return scope.listen(target, type, listener, options);
  target.addEventListener(type, listener, options);
  return () => target.removeEventListener(type, listener, options);
}

export async function mountViewDocsPage(root = document, context = {}) {
  const document = root?.ownerDocument || (root?.nodeType === 9 ? root : globalThis.document);
  if (!document) return () => {};
  const pageRoot = root?.querySelector?.('#docs-article') || document.querySelector('#docs-article') || root;
  if (!pageRoot || STATE.has(pageRoot)) return STATE.get(pageRoot)?.dispose || (() => {});

  const scope = context.scope || null;
  const cleanup = [];
  const code = enhanceCodeBlocks(pageRoot, { scope });
  const toc = createTocObserver(pageRoot, { scope });
  const search = createViewDocsSearch(document, { scope, endpoint: '/docs/1.x/view/search-index.json' });
  const diagnostics = createViewDocsDiagnostics(document, { scope, context });
  cleanup.push(code.dispose, toc.dispose, search.dispose, diagnostics.dispose);

  cleanup.push(listen(scope, document, 'click', (event) => {
    const anchor = event.target?.closest?.('a[href^="#"]');
    if (!anchor) return;
    const id = decodeURIComponent(String(anchor.hash || '').slice(1));
    const target = id ? document.getElementById(id) : null;
    if (!target) return;
    event.preventDefault();
    target.scrollIntoView({ block: 'start', behavior: 'smooth' });
    target.focus?.({ preventScroll: true });
    history.replaceState(history.state, '', anchor.hash);
  }));

  cleanup.push(listen(scope, document, 'keydown', (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    const tag = String(event.target?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || event.target?.isContentEditable) return;
    if (event.key !== '/') return;
    event.preventDefault();
    search.open();
  }));

  document.documentElement.dataset.rnViewDocsReady = 'true';
  document.dispatchEvent(new CustomEvent('rawnode:view-docs:ready', {
    detail: { pageId: context?.page?.metadata?.documentationPageId || null },
  }));

  let disposed = false;
  const dispose = async () => {
    if (disposed) return;
    disposed = true;
    for (const fn of cleanup.reverse()) {
      try { await fn?.(); } catch {}
    }
    STATE.delete(pageRoot);
    delete document.documentElement.dataset.rnViewDocsReady;
  };
  STATE.set(pageRoot, { dispose });
  scope?.own?.(dispose, { label: 'view-docs-page' });
  return dispose;
}

export async function unmountViewDocsPage(root = document) {
  const document = root?.ownerDocument || (root?.nodeType === 9 ? root : globalThis.document);
  const pageRoot = root?.querySelector?.('#docs-article') || document?.querySelector?.('#docs-article') || root;
  await STATE.get(pageRoot)?.dispose?.();
}
