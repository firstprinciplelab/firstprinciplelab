'use strict';

import { docsDiagnostics } from './diagnostics.js';
import { createDocsLocalState } from './local-state.js';

const KEY = Symbol.for('RawNode.Docs.VuexyAdapter.v1');

export class VuexyDocsAdapter {
  constructor(options = {}) {
    this.diagnostics = options.diagnostics || docsDiagnostics();
    this.state = options.state || createDocsLocalState();
    this.shellController = null;
    this.shellBooted = false;
    this.pageMounts = new Map();
  }

  bootShell() {
    if (this.shellBooted) return this;
    this.shellBooted = true;
    this.shellController = new AbortController();
    const signal = this.shellController.signal;

    document.addEventListener('click', (event) => {
      const toggle = event.target?.closest?.('[data-rn-docs-menu-toggle]');
      if (!toggle) return;
      event.preventDefault();
      this.state.toggleSidebar();
    }, { signal });

    document.addEventListener('click', (event) => {
      const theme = event.target?.closest?.('[data-rn-docs-theme-toggle]');
      if (!theme) return;
      event.preventDefault();
      this.state.toggleTheme();
    }, { signal });

    document.addEventListener('click', (event) => {
      if (!event.target?.closest?.('#layout-menu') && !event.target?.closest?.('[data-rn-docs-menu-toggle]') && this.state.sidebarOpen()) this.state.closeSidebar();
    }, { signal, capture: true });

    this.refreshMenu({ initial: true });
    this.refreshScrollbars({ initial: true });
    this.diagnostics.record('vuexy:shell-booted', { helpers: Boolean(globalThis.Helpers), menu: Boolean(globalThis.Menu), bootstrap: Boolean(globalThis.bootstrap) });
    return this;
  }

  mountPage(context = {}) {
    this.bootShell();
    const id = String(context.navigationId ?? context.url?.href ?? Date.now());
    if (this.pageMounts.has(id)) return this.pageMounts.get(id).cleanup;
    const controller = new AbortController();
    const cleanup = () => this.unmountPage({ ...context, pageMountId: id });
    this.pageMounts.set(id, { controller, cleanup });
    this.refreshMenu(context);
    this.refreshNavbar(context);
    this.refreshScrollbars(context);
    this.refreshTooltips(context);
    this.diagnostics.record('vuexy:page-mounted', { navigationId: context.navigationId, pageId: context.target?.dataset?.rnPageId || null });
    return cleanup;
  }

  refreshMenu() {
    const menu = document.getElementById('layout-menu');
    if (!menu) return false;
    // Vuexy main.js owns its Menu instance. The adapter only refreshes state and
    // never constructs a second Menu when one is already attached.
    try { globalThis.Helpers?.setAutoUpdate?.(true); } catch {}
    return true;
  }

  refreshNavbar() {
    const navbar = document.getElementById('layout-navbar');
    if (!navbar) return false;
    navbar.dataset.rnDocsMounted = 'true';
    return true;
  }

  refreshScrollbars() {
    const menuInner = document.querySelector('#layout-menu .menu-inner');
    if (!menuInner || typeof globalThis.PerfectScrollbar !== 'function') return false;
    if (menuInner.__rnDocsPerfectScrollbar) {
      try { menuInner.__rnDocsPerfectScrollbar.update?.(); } catch {}
      return true;
    }
    try {
      menuInner.__rnDocsPerfectScrollbar = new globalThis.PerfectScrollbar(menuInner, { suppressScrollX: true, wheelPropagation: false });
      this.diagnostics.record('vuexy:scrollbar-created');
      return true;
    } catch (error) {
      this.diagnostics.record('vuexy:scrollbar-failed', { message: error?.message || String(error) });
      return false;
    }
  }

  refreshTooltips(context = {}) {
    if (!globalThis.bootstrap?.Tooltip) return false;
    const root = context.target || document;
    for (const element of root.querySelectorAll?.('[data-bs-toggle="tooltip"]') || []) {
      if (element.__rnDocsTooltip) continue;
      try { element.__rnDocsTooltip = new globalThis.bootstrap.Tooltip(element); } catch {}
    }
    return true;
  }

  unmountPage(context = {}) {
    const id = String(context.pageMountId ?? context.navigationId ?? '');
    const record = this.pageMounts.get(id);
    if (!record) return false;
    this.pageMounts.delete(id);
    try { record.controller.abort(); } catch {}
    const root = context.target || document;
    for (const element of root.querySelectorAll?.('[data-bs-toggle="tooltip"]') || []) {
      try { element.__rnDocsTooltip?.dispose?.(); } catch {}
      try { delete element.__rnDocsTooltip; } catch {}
    }
    this.diagnostics.record('vuexy:page-unmounted', { navigationId: context.navigationId });
    return true;
  }

  stop() {
    if (!this.shellBooted) return;
    this.shellBooted = false;
    for (const record of this.pageMounts.values()) try { record.cleanup(); } catch {}
    this.pageMounts.clear();
    try { this.shellController?.abort(); } catch {}
    this.shellController = null;
    const menuInner = document.querySelector('#layout-menu .menu-inner');
    try { menuInner?.__rnDocsPerfectScrollbar?.destroy?.(); } catch {}
    if (menuInner) try { delete menuInner.__rnDocsPerfectScrollbar; } catch {}
    this.diagnostics.record('vuexy:shell-stopped');
  }
}

export function vuexyDocsAdapter(options = {}) {
  if (globalThis[KEY] instanceof VuexyDocsAdapter) return globalThis[KEY];
  const adapter = new VuexyDocsAdapter(options);
  try { Object.defineProperty(globalThis, KEY, { value: adapter, enumerable: false, configurable: false, writable: false }); }
  catch { globalThis[KEY] = adapter; }
  return adapter;
}

export default vuexyDocsAdapter;
