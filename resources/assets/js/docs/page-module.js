'use strict';

import { docsDiagnostics } from './diagnostics.js';
import { createDocsLocalState } from './local-state.js';
import { vuexyDocsAdapter } from './vuexy-adapter.js';
import { mountToc } from './toc.js';
import { mountCodeTools } from './code.js';
import { mountNavigation } from './navigation.js';
import { mountSearch } from './search.js';
import { mountAccessibility } from './accessibility.js';
import { mountOfflineStatus } from './offline.js';

export function createDocsPageModule(options = {}) {
  const diagnostics = options.diagnostics || docsDiagnostics();
  const state = options.state || createDocsLocalState();
  const vuexy = options.vuexy || vuexyDocsAdapter({ diagnostics, state });
  let active = null;

  return Object.freeze({
    priority: 100,
    match(context = {}) {
      return Boolean((context.target || document).querySelector?.('[data-rn-docs-article]') || document.querySelector('[data-rn-docs-shell]'));
    },
    async mount(context = {}) {
      if (active) await active.cleanup('superseded-mount');
      const root = context.target || context.targetElement || document.querySelector('#app') || document;
      const controller = new AbortController();
      const cleanups = [];
      const childContext = { ...context, root, target: root, signal: controller.signal, state, diagnostics, vuexy };
      const add = (cleanup) => { if (typeof cleanup === 'function') cleanups.push(cleanup); };
      context.signal?.addEventListener?.('abort', () => controller.abort(context.signal.reason), { once: true });

      const started = performanceNow();
      add(vuexy.mountPage(childContext));
      add(mountNavigation(root, childContext));
      add(mountToc(root, childContext));
      add(mountCodeTools(root, childContext));
      add(mountSearch(childContext));
      add(mountAccessibility(childContext));
      add(mountOfflineStatus(childContext));

      // One post-commit lifecycle signal is shared by Live and Reactive. Their
      // own canonical runtimes remain responsible for idempotent discovery.
      document.dispatchEvent(new CustomEvent('raw:updated', { detail: { component: root, source: 'docs-page-module', navigationId: context.navigationId } }));
      document.dispatchEvent(new CustomEvent('rawnode:docs:page-mounted', { detail: { navigationId: context.navigationId, pageId: root.dataset?.rnPageId || null } }));
      diagnostics.record('page:mounted', { navigationId: context.navigationId, durationMs: performanceNow() - started, pageId: root.dataset?.rnPageId || null });

      let closed = false;
      const cleanup = async (reason = 'page-unmounted') => {
        if (closed) return;
        closed = true;
        controller.abort(reason);
        for (const dispose of cleanups.splice(0).reverse()) {
          try { await dispose(reason); } catch (error) { diagnostics.record('page:cleanup-failed', { message: error?.message || String(error) }); }
        }
        state.resetPage();
        document.dispatchEvent(new CustomEvent('rawnode:docs:page-unmounted', { detail: { navigationId: context.navigationId, reason } }));
        diagnostics.record('page:unmounted', { navigationId: context.navigationId, reason });
        if (active?.cleanup === cleanup) active = null;
      };
      active = { cleanup, context };
      return cleanup;
    },
    async unmount(context = {}) {
      await active?.cleanup?.(context.reason || 'sdspa-unmount');
    },
    diagnostics() { return diagnostics.snapshot(); },
    stop() { return active?.cleanup?.('module-stopped'); },
  });
}

function performanceNow() { try { return performance.now(); } catch { return Date.now(); } }
export default createDocsPageModule;
