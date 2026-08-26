'use strict';

export function createViewDocsDiagnostics(document, { scope = null, context = {} } = {}) {
  const startedAt = performance.now?.() || Date.now();
  const record = Object.freeze({
    product: 'rawnode-view-docs',
    pageId: context?.page?.metadata?.documentationPageId || null,
    navigationId: context?.navigationId || null,
    mountedAt: Date.now(),
  });
  globalThis.RawNode = globalThis.RawNode || {};
  globalThis.RawNode.viewDocs = Object.freeze({
    ...record,
    snapshot() {
      return Object.freeze({
        ...record,
        durationMs: (performance.now?.() || Date.now()) - startedAt,
        sdspa: globalThis.RawNode?.sdspa?.snapshot?.() || null,
        view: globalThis.RawNode?.view?.snapshot?.() || null,
      });
    },
  });
  const dispose = () => {
    if (globalThis.RawNode?.viewDocs?.pageId === record.pageId) delete globalThis.RawNode.viewDocs;
  };
  scope?.own?.(dispose, { label: 'view-docs-diagnostics' });
  return { dispose };
}
