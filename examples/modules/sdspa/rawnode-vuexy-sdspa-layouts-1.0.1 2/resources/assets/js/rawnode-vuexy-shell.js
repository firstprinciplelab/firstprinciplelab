'use strict';

const STATE = {
  started: false,
  cleanups: [],
};

function normalizePath(value) {
  try {
    const url = new URL(value, location.origin);
    let pathname = url.pathname.replace(/\/+$/, '');
    return pathname || '/';
  } catch {
    return String(value || '').split('#')[0].split('?')[0].replace(/\/+$/, '') || '/';
  }
}

function isInternalLink(anchor) {
  if (!anchor || !anchor.getAttribute) return false;
  const href = anchor.getAttribute('href') || '';
  if (!href || href === 'javascript:void(0);' || href === 'javascript:void(0)' || href.startsWith('#')) return false;
  if (anchor.hasAttribute('download') || anchor.target && anchor.target !== '_self') return false;
  try { return new URL(href, location.origin).origin === location.origin; }
  catch { return false; }
}

function setActiveMenu() {
  const menu = document.getElementById('layout-menu');
  if (!menu) return;

  const current = normalizePath(location.href);
  const items = Array.from(menu.querySelectorAll('.menu-item'));
  for (const item of items) item.classList.remove('active', 'open');

  let selected = null;
  for (const anchor of menu.querySelectorAll('a.menu-link[href]')) {
    anchor.removeAttribute('aria-current');
    if (!isInternalLink(anchor)) continue;
    if (normalizePath(anchor.href) === current) selected = anchor;
  }

  if (!selected) return;
  selected.setAttribute('aria-current', 'page');
  let item = selected.closest('.menu-item');
  while (item && menu.contains(item)) {
    item.classList.add('active');
    const parentSub = item.parentElement?.closest?.('.menu-item');
    if (parentSub) parentSub.classList.add('open', 'active');
    item = parentSub;
  }
}

function closeMobileMenu() {
  document.documentElement.classList.remove('layout-menu-expanded');
  document.body.classList.remove('layout-menu-expanded');
}

function activateVuexyMenu() {
  const menuElement = document.getElementById('layout-menu');
  if (!menuElement) return;

  try {
    if (globalThis.Helpers?.initSidebarToggle) globalThis.Helpers.initSidebarToggle();
    if (globalThis.Helpers?.initPasswordToggle) globalThis.Helpers.initPasswordToggle();
    if (globalThis.Helpers?.initSpeechToText) globalThis.Helpers.initSpeechToText();
  } catch {}

  try {
    if (globalThis.Menu && !menuElement.__rawnodeVuexyMenu) {
      menuElement.__rawnodeVuexyMenu = new globalThis.Menu(menuElement, {
        orientation: 'vertical',
        closeChildren: false,
      });
    }
  } catch {}

  try {
    if (globalThis.PerfectScrollbar && !menuElement.__rawnodeVuexyScrollbar) {
      const inner = menuElement.querySelector('.menu-inner');
      if (inner) menuElement.__rawnodeVuexyScrollbar = new globalThis.PerfectScrollbar(inner, { wheelPropagation: false });
    }
    menuElement.__rawnodeVuexyScrollbar?.update?.();
  } catch {}
}

function activateThemeSwitchers() {
  for (const entry of document.querySelectorAll('[data-theme-value]')) {
    if (entry.__rawnodeThemeBound) continue;
    entry.__rawnodeThemeBound = true;
    entry.addEventListener('click', () => {
      const value = entry.getAttribute('data-theme-value') || 'system';
      const resolved = value === 'system'
        ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
        : value;
      document.documentElement.setAttribute('data-bs-theme', resolved);
      try { localStorage.setItem('rawnode.docs.theme', value); } catch {}
    });
  }

  try {
    const stored = localStorage.getItem('rawnode.docs.theme');
    if (stored) {
      const resolved = stored === 'system'
        ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
        : stored;
      document.documentElement.setAttribute('data-bs-theme', resolved);
    }
  } catch {}
}

function activate() {
  setActiveMenu();
  activateVuexyMenu();
  activateThemeSwitchers();
  closeMobileMenu();
  document.dispatchEvent(new CustomEvent('rawnode:vuexy:ready', {
    detail: { path: location.pathname, owner: globalThis.__RAWNODE_SDSPA_OWNER__ || null },
  }));
}

function onReady() { activate(); }
function onPopstate() { queueMicrotask(activate); }

export function startVuexyShell() {
  if (STATE.started) return stopVuexyShell;
  STATE.started = true;
  document.addEventListener('sdspa:navigation:ready', onReady);
  document.addEventListener('rawnode:sdspa:ready', onReady);
  window.addEventListener('popstate', onPopstate);
  STATE.cleanups.push(() => document.removeEventListener('sdspa:navigation:ready', onReady));
  STATE.cleanups.push(() => document.removeEventListener('rawnode:sdspa:ready', onReady));
  STATE.cleanups.push(() => window.removeEventListener('popstate', onPopstate));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', activate, { once: true });
  else queueMicrotask(activate);
  return stopVuexyShell;
}

export function stopVuexyShell() {
  while (STATE.cleanups.length) {
    try { STATE.cleanups.pop()(); } catch {}
  }
  STATE.started = false;
}

startVuexyShell();

export default Object.freeze({ start: startVuexyShell, stop: stopVuexyShell, refresh: activate });
