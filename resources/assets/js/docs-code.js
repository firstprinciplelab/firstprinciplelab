// resources/assets/js/docs-code.js

import DocsCode from './components/DocsCode.js';

const RUNTIME_VERSION = 1;
const STATE_KEY = Symbol.for('rawnode.docs-code.runtime');
const globalObject = globalThis;
const previous = globalObject[STATE_KEY];

if (previous?.version >= RUNTIME_VERSION) {
  previous.refresh?.(document);
} else {
  previous?.abortController?.abort?.();

  const abortController = new AbortController();
  const { signal } = abortController;

  if (globalObject.customElements && !customElements.get('docs-code')) {
    customElements.define('docs-code', DocsCode);
  }

  function normalizeRoot(root) {
    if (!root) return document;
    if (root.nodeType) return root;
    return root.targetElement || root.target || root.container || document;
  }

  function refreshDocsCode(root = document) {
    const scope = normalizeRoot(root);

    queueMicrotask(() => {
      try {
        customElements.upgrade?.(scope);
      } catch {}

      const nodes = [];

      if (scope.nodeType === 1 && scope.matches?.('docs-code')) {
        nodes.push(scope);
      }

      scope.querySelectorAll?.('docs-code').forEach((node) => nodes.push(node));

      for (const node of new Set(nodes)) {
        try {
          if (typeof node.refresh === 'function') node.refresh();
          else if (typeof node.render === 'function') node.render();
        } catch (error) {
          console.warn('[RawNode DocsCode] Refresh failed:', error);
        }
      }
    });
  }

  const events = [
    'raw:updated',
    'raw:page',
    'rawnode:sdspa:dom:committed',
    'rawnode:sdspa:page:ready',
    'rawnode:sdspa:success',
    'rawnode:docs:mounted',
  ];

  document.addEventListener(
    'DOMContentLoaded',
    () => refreshDocsCode(document),
    { once: true, signal },
  );

  for (const eventName of events) {
    document.addEventListener(
      eventName,
      (event) => refreshDocsCode(event?.detail || document),
      { signal },
    );
  }

  const api = {
    version: RUNTIME_VERSION,
    abortController,
    refresh: refreshDocsCode,
    destroy() {
      abortController.abort();
    },
  };

  globalObject[STATE_KEY] = api;
  globalObject.RawNodeDocsCode = {
    ...(globalObject.RawNodeDocsCode || {}),
    ...api,
  };

  refreshDocsCode(document);
}
