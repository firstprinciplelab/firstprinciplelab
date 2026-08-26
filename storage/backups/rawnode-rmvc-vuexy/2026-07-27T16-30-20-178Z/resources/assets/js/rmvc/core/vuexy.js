'use strict';

import { initials } from './dom.js';

function bootstrapApi() {
  return globalThis.bootstrap || null;
}

function refreshBootstrapWidgets(root = document) {
  const api = bootstrapApi();
  if (!api) return;

  for (const element of root.querySelectorAll?.('[data-bs-toggle="tooltip"]') || []) {
    api.Tooltip?.getOrCreateInstance?.(element);
  }
  for (const element of root.querySelectorAll?.('[data-bs-toggle="popover"]') || []) {
    api.Popover?.getOrCreateInstance?.(element);
  }
}

function normalizePath(value) {
  try {
    const url = new URL(value, location.origin);
    return url.pathname.replace(/\/+$/, '') || '/';
  } catch {
    return String(value || '').replace(/\/+$/, '') || '/';
  }
}

export function syncActiveMenu(pathname = location.pathname) {
  const current = normalizePath(pathname);

  for (const item of document.querySelectorAll('[data-rmvc-menu-item]')) {
    const anchor = item.querySelector('a[href]');
    const target = normalizePath(anchor?.getAttribute('href'));
    const active = current === target || (target !== '/rmvc' && current.startsWith(`${target}/`));
    item.classList.toggle('active', active);
  }
}

export function applyTheme(theme) {
  const requested = String(theme || 'dark').toLowerCase();
  const resolved = requested === 'system'
    ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : requested;
  document.documentElement.setAttribute('data-bs-theme', resolved === 'dark' ? 'dark' : 'light');
  document.documentElement.dataset.rmvcTheme = requested;
}

export function updateShell(store, route = null) {
  const user = store.get('user', null);
  const name = user?.name || 'RawNode Developer';

  for (const node of document.querySelectorAll('[data-rmvc-user-name]')) node.textContent = name;
  for (const node of document.querySelectorAll('[data-rmvc-avatar]')) node.textContent = initials(name);

  const count = store.get('projectCount', 0);
  for (const node of document.querySelectorAll('[data-project-count]')) node.textContent = String(count);

  const breadcrumb = document.querySelector('[data-rmvc-breadcrumb]');
  if (breadcrumb) {
    breadcrumb.textContent = route?.meta?.title || route?.name || 'Reactive MVC';
  }
}

export function installVuexyBridge(router, store) {
  const progress = document.querySelector('#rmvc-progress');
  const outlet = document.querySelector('[data-rmvc-outlet]');
  const disposers = [];

  const begin = () => progress?.classList.add('is-active');
  const finish = () => {
    progress?.classList.remove('is-active');
    outlet?.classList.remove('rmvc-route-enter');
    void outlet?.offsetWidth;
    outlet?.classList.add('rmvc-route-enter');
  };

  disposers.push(router.on('navigation:start', begin));
  disposers.push(router.on('navigation:committed', ({ route, request } = {}) => {
    finish();
    syncActiveMenu(request?.url?.pathname || location.pathname);
    updateShell(store, route);
    refreshBootstrapWidgets(document);
    outlet?.focus?.({ preventScroll: true });
  }));
  disposers.push(router.on('navigation:error', finish));
  disposers.push(router.on('navigation:aborted', finish));
  disposers.push(router.on('navigation:cancelled', finish));

  const onThemeClick = (event) => {
    const button = event.target.closest?.('[data-theme-choice]');
    if (!button) return;
    store.set('theme', button.dataset.themeChoice);
  };
  document.addEventListener('click', onThemeClick);
  disposers.push(() => document.removeEventListener('click', onThemeClick));

  const offTheme = store.subscribe('theme', () => applyTheme(store.get('theme', 'dark')));
  disposers.push(offTheme);

  const offUser = store.subscribe('user', () => updateShell(store, router.currentRoute));
  const offCount = store.subscribe('projectCount', () => updateShell(store, router.currentRoute));
  disposers.push(offUser, offCount);

  applyTheme(store.get('theme', 'dark'));
  syncActiveMenu();
  updateShell(store, router.currentRoute);
  refreshBootstrapWidgets(document);

  return () => {
    for (const dispose of disposers.splice(0).reverse()) {
      try { dispose?.(); } catch {}
    }
  };
}
