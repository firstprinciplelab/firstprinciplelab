'use strict';
export async function mount(context = {}) {
  const { root, signal, navigationId, state } = context; if (!root) throw new Error('SDSPA target is unavailable.');
  const controller = new AbortController(); signal?.addEventListener?.('abort', () => controller.abort(signal.reason), { once: true });
  root.dataset.sdspaModule = 'documentation-search'; root.dataset.sdspaNavigationId = String(navigationId || ''); const input = root.querySelector('[data-doc-search]'); input?.focus?.();
  return () => { controller.abort(); delete root.dataset.sdspaModule; delete root.dataset.sdspaNavigationId; };
}
export async function unmount(context = {}) { context.root?.setAttribute?.('aria-busy', 'true'); }
