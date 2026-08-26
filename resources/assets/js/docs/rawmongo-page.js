'use strict';

const mounted = new WeakMap();
const RAWMONGO_ROOT = '/docs/1.x/rawmongo';
const MIN_COMPLETE_MENU_LINKS = 800;
const SHELL_RELOAD_PREFIX = 'rawnode:rawmongo-docs:shell-reload:';

function normalizePath(value, base = null) {
  try {
    const fallback = base || globalThis.location?.href || 'http://rawnode.local/';
    const url = new URL(String(value || RAWMONGO_ROOT), fallback);
    return decodeURIComponent(url.pathname).replace(/\/+$/, '') || '/';
  } catch {
    return String(value || RAWMONGO_ROOT).split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  }
}

export function rawMongoDocsTargetUrl(context = {}) {
  const candidate = context.page?.canonicalUrl
    || context.page?.url
    || context.url
    || context.navigation?.metadata?.url
    || globalThis.location?.href
    || RAWMONGO_ROOT;
  try {
    return new URL(String(candidate), globalThis.location?.href || 'http://rawnode.local/');
  } catch {
    return new URL(RAWMONGO_ROOT, globalThis.location?.href || 'http://rawnode.local/');
  }
}

function rawMongoMenuLinks(documentNode = globalThis.document) {
  const menu = documentNode?.querySelector?.('#layout-menu');
  if (!menu) return { menu: null, links: [] };
  const origin = globalThis.location?.origin || 'http://rawnode.local';
  const links = [];
  for (const link of menu.querySelectorAll?.('a[href]') || []) {
    const href = link.getAttribute?.('href') || '';
    if (!href || href.startsWith('#') || /^javascript:/i.test(href)) continue;
    let url;
    try { url = new URL(href, origin); } catch { continue; }
    if (url.origin !== origin) continue;
    if (normalizePath(url.href, origin).startsWith(RAWMONGO_ROOT)) links.push(link);
  }
  return { menu, links };
}

export function inspectRawMongoSidebar(documentNode = globalThis.document) {
  const { menu, links } = rawMongoMenuLinks(documentNode);
  const paths = links.map((link) => normalizePath(link.href || link.getAttribute?.('href')));
  const complete = Boolean(menu) && links.length >= MIN_COMPLETE_MENU_LINKS;
  return Object.freeze({
    present: Boolean(menu),
    complete,
    links: links.length,
    paths: Object.freeze(paths),
  });
}

function storageGet(key) {
  try { return globalThis.sessionStorage?.getItem?.(key) || null; }
  catch { return null; }
}
function storageSet(key, value) {
  try { globalThis.sessionStorage?.setItem?.(key, value); }
  catch {}
}
function storageDelete(key) {
  try { globalThis.sessionStorage?.removeItem?.(key); }
  catch {}
}

/**
 * RawMongo owns one large persistent documentation shell. When navigation
 * enters RawMongo from a different documentation product, the old shell may
 * still be present because the menu is intentionally absent from the SDSPA
 * manifest. Perform at most one full-document handoff for that destination.
 */
export function ensureRawMongoSidebar(context = {}, documentNode = globalThis.document) {
  const target = rawMongoDocsTargetUrl(context);
  const targetPath = normalizePath(target.href);
  if (!targetPath.startsWith(RAWMONGO_ROOT)) {
    return Object.freeze({ ready: true, reload: false, target: target.href, links: 0 });
  }

  const inspection = inspectRawMongoSidebar(documentNode);
  const key = `${SHELL_RELOAD_PREFIX}${targetPath}`;
  if (inspection.complete) {
    storageDelete(key);
    documentNode?.documentElement?.setAttribute?.('data-rn-rawmongo-docs-shell', 'ready');
    return Object.freeze({ ready: true, reload: false, target: target.href, links: inspection.links });
  }

  documentNode?.documentElement?.setAttribute?.('data-rn-rawmongo-docs-shell', 'handoff-required');
  if (storageGet(key) === '1') {
    documentNode?.documentElement?.setAttribute?.('data-rn-rawmongo-docs-shell', 'incomplete');
    return Object.freeze({ ready: false, reload: false, target: target.href, links: inspection.links });
  }

  storageSet(key, '1');
  try {
    globalThis.location?.replace?.(target.href);
    return Object.freeze({ ready: false, reload: true, target: target.href, links: inspection.links });
  } catch {
    return Object.freeze({ ready: false, reload: false, target: target.href, links: inspection.links });
  }
}

function allRawMongoMenuItems(menu, links) {
  const items = new Set();
  for (const link of links) {
    let item = link.closest?.('.menu-item') || null;
    while (item && menu?.contains?.(item)) {
      items.add(item);
      item = item.parentElement?.closest?.('.menu-item') || null;
    }
  }
  return items;
}

export function syncRawMongoSidebar(context = {}, documentNode = globalThis.document) {
  const targetPath = normalizePath(rawMongoDocsTargetUrl(context).href);
  const { menu, links } = rawMongoMenuLinks(documentNode);
  if (!menu || !links.length) return Object.freeze({ matched: false, targetPath, links: links.length });

  const items = allRawMongoMenuItems(menu, links);
  for (const item of items) item.classList?.remove?.('active', 'open');
  for (const link of links) {
    link.removeAttribute?.('aria-current');
    const item = link.closest?.('.menu-item');
    const trigger = item?.querySelector?.(':scope > .menu-link');
    if (trigger?.hasAttribute?.('aria-expanded')) trigger.setAttribute('aria-expanded', 'false');
  }

  let best = null;
  for (const link of links) {
    const href = link.getAttribute?.('href') || link.href || '';
    const path = normalizePath(href, globalThis.location?.href);
    const exact = path === targetPath;
    const prefix = path !== RAWMONGO_ROOT && targetPath.startsWith(`${path}/`);
    if (!exact && !prefix) continue;
    if (!best || exact || path.length > best.path.length) best = { link, path, exact };
    if (exact) break;
  }

  if (!best) return Object.freeze({ matched: false, targetPath, links: links.length });

  best.link.setAttribute?.('aria-current', 'page');
  let item = best.link.closest?.('.menu-item') || null;
  if (item) item.classList?.add?.('active');
  while (item && menu.contains?.(item)) {
    item.classList?.add?.('active', 'open');
    const trigger = item.querySelector?.(':scope > .menu-link');
    if (trigger?.hasAttribute?.('aria-expanded')) trigger.setAttribute('aria-expanded', 'true');
    item = item.parentElement?.closest?.('.menu-item') || null;
  }

  return Object.freeze({
    matched: true,
    targetPath,
    href: best.link.getAttribute?.('href') || best.link.href || null,
    links: links.length,
  });
}

function copyButtons(root, signal) {
  const disposers = [];
  const timers = new Set();
  for (const block of root.querySelectorAll('pre')) {
    if (block.closest('[data-rn-no-copy]')) continue;
    const wrapper = block.parentElement;
    if (!wrapper || wrapper.querySelector(':scope > [data-rn-copy-code]')) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'rn-rawmongo-copy-code';
    button.dataset.rnCopyCode = 'true';
    button.textContent = 'Copy';
    const handler = async () => {
      const text = block.textContent || '';
      try {
        await navigator.clipboard.writeText(text);
        button.textContent = 'Copied';
      } catch {
        button.textContent = 'Copy failed';
      }
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (button.isConnected) button.textContent = 'Copy';
      }, 1400);
      timers.add(timer);
    };
    button.addEventListener('click', handler, { signal });
    wrapper.classList.add('rn-rawmongo-code-wrap');
    wrapper.insertBefore(button, block);
    disposers.push(() => button.remove());
  }
  return () => {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    disposers.forEach((dispose) => dispose());
  };
}

function markExternalLinks(root) {
  for (const link of root.querySelectorAll('a[href]')) {
    let url;
    try { url = new URL(link.href, location.href); } catch { continue; }
    if (url.origin === location.origin) continue;
    link.rel = 'noopener noreferrer';
    if (!link.hasAttribute('target')) link.target = '_blank';
  }
}

function decorate(root, context, signal) {
  root.dataset.rawmongoDocs = 'ready';
  markExternalLinks(root);
  syncRawMongoSidebar(context);
  const disposeCopy = copyButtons(root, signal);
  return () => {
    disposeCopy();
    delete root.dataset.rawmongoDocs;
  };
}

export function match(context = {}) {
  return normalizePath(rawMongoDocsTargetUrl(context).href).startsWith(RAWMONGO_ROOT);
}

export async function mount(context = {}) {
  const root = context.root || context.target || document.querySelector('#app');
  if (!root) throw new Error('RawMongo docs page target is unavailable.');

  const previous = mounted.get(root);
  previous?.controller?.abort?.('superseded-mount');
  previous?.cleanup?.();

  const shell = ensureRawMongoSidebar(context);
  if (shell.reload) return () => {};

  const controller = new AbortController();
  context.signal?.addEventListener?.('abort', () => controller.abort(context.signal.reason), { once: true });
  const cleanup = decorate(root, context, controller.signal);
  const record = { controller, cleanup };
  mounted.set(root, record);
  return () => {
    controller.abort();
    cleanup();
    mounted.delete(root);
  };
}

export async function update(context = {}) {
  const root = context.root || context.target || document.querySelector('#app');
  if (!root) return;

  const existing = mounted.get(root);
  existing?.controller?.abort?.('page-update');
  existing?.cleanup?.();

  const shell = ensureRawMongoSidebar(context);
  if (shell.reload) {
    mounted.delete(root);
    return;
  }

  const controller = new AbortController();
  context.signal?.addEventListener?.('abort', () => controller.abort(context.signal.reason), { once: true });
  mounted.set(root, { controller, cleanup: decorate(root, context, controller.signal) });
}

export async function unmount(context = {}) {
  const root = context.root || context.target || document.querySelector('#app');
  const record = root ? mounted.get(root) : null;
  record?.controller?.abort?.('page-unmount');
  record?.cleanup?.();
  if (root) mounted.delete(root);
}

export default {
  match,
  mount,
  update,
  unmount,
  inspectRawMongoSidebar,
  syncRawMongoSidebar,
};
