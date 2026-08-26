'use strict';

/**
 * RawNode Official Documentation Runtime
 * --------------------------------------
 * One zero-dependency documentation controller for full page loads and RawNode
 * SDSPA navigations. Vuexy remains responsible for the shell; this file owns
 * documentation behavior only.
 */

const GLOBAL = typeof globalThis !== 'undefined' ? globalThis : window;
const MODULE_KEY = '__rawnodeDocsEnterpriseModule';
const RUNTIME_KEY = '__rawnodeDocs';
const RUNTIME_VERSION = 10;

const STORAGE = Object.freeze({
  theme: 'rawnode-docs-theme',
  layout: 'rawnode:docs:layout',
  sidebar: 'rawnode:docs:sidebar',
  header: 'rawnode:docs:header',
  toc: 'rawnode:docs:toc',
  mode: 'rawnode:docs:reading-mode',
  sidebarScroll: 'rawnode:docs:sidebar-scroll',
  sidebarGroups: 'rawnode:docs:sidebar-groups',
});

const READING_MODES = Object.freeze({
  normal: { sidebar: true, header: true, toc: true },
  focus: { sidebar: false, header: false, toc: false },
  reference: { sidebar: false, header: true, toc: true },
  navigation: { sidebar: true, header: true, toc: false },
});

const ADMONITIONS = Object.freeze({
  NOTE: ['note', 'Note', 'tabler-info-circle'],
  INFO: ['info', 'Info', 'tabler-info-circle'],
  TIP: ['tip', 'Tip', 'tabler-bulb'],
  SUCCESS: ['success', 'Success', 'tabler-circle-check'],
  WARN: ['warning', 'Warning', 'tabler-alert-triangle'],
  WARNING: ['warning', 'Warning', 'tabler-alert-triangle'],
  CAUTION: ['caution', 'Caution', 'tabler-alert-triangle'],
  DANGER: ['danger', 'Danger', 'tabler-alert-octagon'],
  ERROR: ['error', 'Error', 'tabler-alert-octagon'],
  SECURITY: ['security', 'Security', 'tabler-shield-lock'],
  PERFORMANCE: ['performance', 'Performance', 'tabler-gauge'],
  DEPRECATED: ['deprecated', 'Deprecated', 'tabler-clock-exclamation'],
  EXPERIMENTAL: ['experimental', 'Experimental', 'tabler-flask'],
  BREAKING: ['breaking', 'Breaking change', 'tabler-alert-hexagon'],
});

const SDSPA_EVENTS = Object.freeze([
  // Canonical RawNode SDSPA v3 lifecycle.
  'sdspa:navigation:ready',
  'rawnode:sdspa:navigated',

  // Compatibility lifecycle aliases retained during migration.
  'raw:updated',
  'raw:page',
  'rawnode:page:load',
  'rawnode:sdspa:page:load',
  'rawnode:sdspa:assets:loaded',
  'rawnode:sdspa:success',
  'rawnode:sdspa:finish',
  'rawnode:sdspa:after',
  'rawnode:navigation:complete',
]);

function $(selector, root = document) {
  return root?.querySelector?.(selector) || null;
}

function $$(selector, root = document) {
  return Array.from(root?.querySelectorAll?.(selector) || []);
}

function safeStorageGet(key, fallback = null) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value;
  } catch {
    return fallback;
  }
}

function safeStorageSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

function safeJsonParse(value, fallback = null) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function normalizePath(value) {
  try {
    const url = new URL(value || '/', window.location.origin);
    const path = (url.pathname || '/').replace(/\/{2,}/g, '/').replace(/\/$/, '');
    return path || '/';
  } catch {
    return '';
  }
}

function isExternalHref(value) {
  try {
    const url = new URL(value, window.location.origin);
    return url.origin !== window.location.origin;
  } catch {
    return false;
  }
}

function slugify(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'section';
}

function uniqueHeadingId(base, used) {
  let candidate = base || 'section';
  let counter = 2;
  while (used.has(candidate) || document.getElementById(candidate)) {
    candidate = `${base}-${counter++}`;
  }
  used.add(candidate);
  return candidate;
}

function debounce(fn, delay = 180) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

function isEditableTarget(target) {
  if (!target) return false;
  const tag = String(target.tagName || '').toLowerCase();
  return target.isContentEditable || ['input', 'textarea', 'select'].includes(tag);
}

function copyText(value) {
  const text = String(value ?? '');
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  textarea.remove();
  return Promise.resolve();
}

function setTemporaryButtonLabel(button, label, timeout = 1400) {
  if (!button) return;
  const original = button.dataset.docsOriginalHtml || button.innerHTML;
  button.dataset.docsOriginalHtml = original;
  button.innerHTML = label;
  clearTimeout(button.__rnDocsLabelTimer);
  button.__rnDocsLabelTimer = setTimeout(() => {
    button.innerHTML = original;
  }, timeout);
}

class Lifecycle {
  constructor() {
    this.controller = new AbortController();
    this.cleanups = [];
  }

  get signal() {
    return this.controller.signal;
  }

  add(fn) {
    if (typeof fn === 'function') this.cleanups.push(fn);
    return fn;
  }

  destroy() {
    try { this.controller.abort(); } catch {}
    for (const cleanup of this.cleanups.splice(0).reverse()) {
      try { cleanup(); } catch {}
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Theme controller                                                           */
/* -------------------------------------------------------------------------- */

function readDocsSkin() {
  // #app is the authoritative region replaced by every SDSPA navigation.
  const fromApp = document
    .querySelector('#app[data-rn-docs-skin]')
    ?.getAttribute('data-rn-docs-skin')
    ?.trim();

  const fromLayout = document
    .querySelector('#rn-docs-layout[data-rn-docs-skin]')
    ?.getAttribute('data-rn-docs-skin')
    ?.trim();

  const fromMeta = document
    .querySelector('meta[name="rawnode-docs-skin"]')
    ?.getAttribute('content')
    ?.trim();

  return fromApp
    || fromLayout
    || fromMeta
    || document.documentElement.getAttribute('data-rn-docs-skin')
    || 'node-emerald';
}

function applyDocsSkinFromDocument() {
  const skin = readDocsSkin();
  if (!skin) return;

  document.documentElement.setAttribute('data-rn-docs-skin', skin);
  document.body?.setAttribute('data-rn-docs-skin', skin);
}

function normalizeTheme(value) {
  const theme = String(value || '').trim().toLowerCase();
  return ['light', 'dark', 'system'].includes(theme) ? theme : 'system';
}

function resolvedTheme(preference) {
  const normalized = normalizeTheme(preference);
  if (normalized !== 'system') return normalized;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function vuexyThemeStorageKey() {
  const template = document.documentElement.getAttribute('data-template') || 'vertical-menu-template-dark';
  return `templateCustomizer-${template}--Theme`;
}

function readThemePreference() {
  return normalizeTheme(
    safeStorageGet(STORAGE.theme) ||
    safeStorageGet(vuexyThemeStorageKey()) ||
    document.documentElement.getAttribute('data-bs-theme') ||
    'system',
  );
}

function updateThemeColorMeta(theme) {
  requestAnimationFrame(() => {
    const styles = getComputedStyle(document.documentElement);
    const fallback = theme === 'dark' ? '#161d31' : '#ffffff';
    const color = styles.getPropertyValue('--bs-body-bg').trim() || fallback;
    $$('meta[name="theme-color"]').forEach((meta) => meta.setAttribute('content', color));
  });
}

function updateThemeSwitcherUi(preference) {
  const icons = {
    light: 'tabler-sun',
    dark: 'tabler-moon-stars',
    system: 'tabler-device-desktop-analytics',
  };

  $$('[data-bs-theme-value]').forEach((button) => {
    const active = button.dataset.bsThemeValue === preference;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  const activeIcon = $('.theme-icon-active');
  if (activeIcon) {
    activeIcon.classList.remove('tabler-sun', 'tabler-moon-stars', 'tabler-device-desktop-analytics');
    activeIcon.classList.add(icons[preference] || icons.system);
    activeIcon.dataset.icon = (icons[preference] || icons.system).replace(/^tabler-/, '');
  }
}

function applyTheme(preference, { persist = true } = {}) {
  const normalized = normalizeTheme(preference);
  const effective = resolvedTheme(normalized);
  const root = document.documentElement;

  root.setAttribute('data-bs-theme', effective);
  root.dataset.docsThemePreference = normalized;

  if (typeof GLOBAL.Helpers?.setTheme === 'function') {
    try { GLOBAL.Helpers.setTheme(effective); } catch {}
  }

  if (persist) {
    safeStorageSet(STORAGE.theme, normalized);
    safeStorageSet(vuexyThemeStorageKey(), normalized);
  }

  updateThemeSwitcherUi(normalized);
  updateThemeColorMeta(effective);

  document.dispatchEvent(new CustomEvent('rawnode:docs:theme', {
    detail: { preference: normalized, effective },
  }));

  return { preference: normalized, effective };
}

function setupThemeController(lifecycle) {
  let preference = readThemePreference();
  applyTheme(preference, { persist: false });

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-bs-theme-value]');
    if (!button) return;
    event.preventDefault();
    preference = normalizeTheme(button.dataset.bsThemeValue);
    applyTheme(preference);
  }, { signal: lifecycle.signal });

  const media = window.matchMedia?.('(prefers-color-scheme: dark)');
  if (media) {
    const handler = () => {
      if (preference === 'system') applyTheme('system', { persist: false });
    };
    if (media.addEventListener) media.addEventListener('change', handler);
    else media.addListener?.(handler);
    lifecycle.add(() => {
      if (media.removeEventListener) media.removeEventListener('change', handler);
      else media.removeListener?.(handler);
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Sidebar controller                                                         */
/* -------------------------------------------------------------------------- */

function sidebarItemKey(item) {
  if (!item) return '';
  const explicit = item.getAttribute('data-docs-nav-key');
  if (explicit) return explicit;

  const directLink = item.querySelector(':scope > a[href]');
  const href = directLink?.getAttribute('href') || '';
  if (href && !href.startsWith('javascript:') && href !== '#') return normalizePath(href) || href;

  return String(directLink?.textContent || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function readOpenSidebarGroups() {
  const stored = safeJsonParse(safeStorageGet(STORAGE.sidebarGroups, '[]'), []);
  return new Set(Array.isArray(stored) ? stored.map(String) : []);
}

function persistOpenSidebarGroups(nav) {
  if (!nav) return;
  const keys = $$('.menu-item.open', nav)
    .filter((item) => item.querySelector(':scope > .menu-link.menu-toggle'))
    .map(sidebarItemKey)
    .filter(Boolean);
  safeStorageSet(STORAGE.sidebarGroups, JSON.stringify([...new Set(keys)]));
}

function markActiveSidebar() {
  const nav = $('[data-docs-sidebar-nav]');
  if (!nav) return;

  const current = normalizePath(window.location.pathname);
  const savedOpen = readOpenSidebarGroups();
  const items = $$('.menu-item', nav);

  items.forEach((item) => {
    item.classList.remove('active');
    const toggle = item.querySelector(':scope > .menu-link.menu-toggle');
    if (!toggle) return;
    const restored = savedOpen.has(sidebarItemKey(item));
    item.classList.toggle('open', restored);
    toggle.setAttribute('aria-expanded', restored ? 'true' : 'false');
  });

  $$('a[aria-current="page"]', nav).forEach((link) => link.removeAttribute('aria-current'));

  let activeLink = null;
  let activeScore = -1;

  $$('a[href]', nav).forEach((link) => {
    const href = link.getAttribute('href') || '';
    if (!href || href.startsWith('#') || href.startsWith('javascript:') || isExternalHref(href)) return;
    const path = normalizePath(href);
    if (!path) return;

    const exact = path === current;
    const prefix = current.startsWith(`${path}/`);
    const score = exact ? 100000 + path.length : (prefix ? path.length : -1);
    if (score > activeScore) {
      activeScore = score;
      activeLink = link;
    }
  });

  if (!activeLink) return;

  activeLink.setAttribute('aria-current', 'page');
  const activeItem = activeLink.closest('.menu-item');
  activeItem?.classList.add('active');

  let parent = activeItem?.parentElement?.closest('.menu-item') || null;
  while (parent) {
    parent.classList.add('open');
    const toggle = parent.querySelector(':scope > .menu-link.menu-toggle');
    toggle?.setAttribute('aria-expanded', 'true');
    parent = parent.parentElement?.closest('.menu-item') || null;
  }
}

function closeVuexyMobileMenu() {
  if (window.innerWidth >= 1200) return;
  document.documentElement.classList.remove('layout-menu-expanded');
  document.body.classList.remove('layout-menu-expanded');
  const overlay = $('.layout-overlay');
  if (overlay?.classList.contains('show')) overlay.click();
}

function setupSidebarController(lifecycle) {
  const nav = $('[data-docs-sidebar-nav]');
  markActiveSidebar();
  if (!nav) return;

  const storedScroll = Number(safeStorageGet(STORAGE.sidebarScroll, '0')) || 0;
  requestAnimationFrame(() => {
    nav.scrollTop = Math.max(0, storedScroll);

    const active = nav.querySelector('[aria-current="page"]');
    if (active && (active.offsetTop < nav.scrollTop || active.offsetTop > nav.scrollTop + nav.clientHeight - 80)) {
      try { active.scrollIntoView({ block: 'nearest' }); } catch {}
    }
  });

  const saveScroll = debounce(() => {
    safeStorageSet(STORAGE.sidebarScroll, String(Math.max(0, Math.round(nav.scrollTop))));
  }, 120);
  nav.addEventListener('scroll', saveScroll, { passive: true, signal: lifecycle.signal });

  nav.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]');
    if (!link) return;

    if (link.classList.contains('menu-toggle')) {
      setTimeout(() => persistOpenSidebarGroups(nav), 40);
      return;
    }

    closeVuexyMobileMenu();
  }, { signal: lifecycle.signal });

  lifecycle.add(() => {
    safeStorageSet(STORAGE.sidebarScroll, String(Math.max(0, Math.round(nav.scrollTop))));
    persistOpenSidebarGroups(nav);
  });
}

/* -------------------------------------------------------------------------- */
/* Markdown/article enhancement                                               */
/* -------------------------------------------------------------------------- */

function makeAdmonition(quote) {
  const firstParagraph = quote.querySelector(':scope > p:first-child') || quote.querySelector('p');
  if (!firstParagraph) return null;

  const raw = String(firstParagraph.textContent || '').trim();
  const match = raw.match(/^\[!(NOTE|INFO|TIP|SUCCESS|WARN|WARNING|CAUTION|DANGER|ERROR|SECURITY|PERFORMANCE|DEPRECATED|EXPERIMENTAL|BREAKING)\]\s*/i);
  if (!match) return null;

  const key = match[1].toUpperCase();
  const [tone, label, icon] = ADMONITIONS[key] || ADMONITIONS.NOTE;
  firstParagraph.textContent = raw.replace(match[0], '').trim();

  const callout = document.createElement('div');
  callout.className = `docs-callout docs-callout-${tone}`;
  callout.setAttribute('role', ['danger', 'error', 'security', 'breaking'].includes(tone) ? 'alert' : 'note');

  const title = document.createElement('div');
  title.className = 'docs-callout-title';
  title.innerHTML = `<i class="icon-base ti ${icon}"></i><span>${escapeHtml(label)}</span>`;

  const body = document.createElement('div');
  body.className = 'docs-callout-body';
  while (quote.firstChild) body.appendChild(quote.firstChild);

  callout.append(title, body);
  return callout;
}

function enhanceTaskLists(article) {
  $$('li', article).forEach((item) => {
    const checkbox = item.querySelector(':scope > input[type="checkbox"]');
    if (!checkbox) return;
    item.classList.add('docs-task-list-item');
    item.parentElement?.classList.add('docs-task-list');
    checkbox.disabled = true;
  });
}

function enhanceArticle() {
  const article = $('[data-docs-markdown-content]');
  if (!article) return [];

  const pageTitle = $('.docs-page-header h1')?.textContent?.trim();
  const firstH1 = article.querySelector(':scope > h1:first-child');
  if (pageTitle && firstH1 && firstH1.textContent.trim() === pageTitle) firstH1.remove();

  const used = new Set();
  const headings = $$('h1, h2, h3, h4', article);
  headings.forEach((heading) => {
    if (!heading.id) heading.id = uniqueHeadingId(slugify(heading.textContent), used);
    else used.add(heading.id);

    if (!heading.querySelector(':scope > .docs-heading-anchor')) {
      const anchor = document.createElement('a');
      anchor.className = 'docs-heading-anchor';
      anchor.href = `#${heading.id}`;
      anchor.setAttribute('aria-label', `Link to ${heading.textContent.trim()}`);
      anchor.innerHTML = '<i class="icon-base ti tabler-link"></i>';
      heading.appendChild(anchor);
    }
  });

  $$('table', article).forEach((table) => {
    table.classList.add('table', 'table-hover', 'align-middle', 'docs-table');
    if (!table.parentElement?.classList.contains('docs-table-wrap')) {
      const wrapper = document.createElement('div');
      wrapper.className = 'docs-table-wrap table-responsive docs-wide';
      wrapper.setAttribute('role', 'region');
      wrapper.setAttribute('aria-label', 'Scrollable documentation table');
      table.parentNode.insertBefore(wrapper, table);
      wrapper.appendChild(table);
    }
  });

  $$('img', article).forEach((image) => {
    image.loading = image.loading || 'lazy';
    image.decoding = image.decoding || 'async';
    image.classList.add('docs-image');
  });

  $$('a[href]', article).forEach((link) => {
    const href = link.getAttribute('href') || '';
    if (/^https?:\/\//i.test(href) && isExternalHref(href)) {
      link.target = link.target || '_blank';
      link.rel = 'noopener noreferrer';
      link.classList.add('docs-external-link');
    }
  });

  $$('blockquote', article).forEach((quote) => {
    const replacement = makeAdmonition(quote);
    if (replacement) quote.replaceWith(replacement);
  });

  $$('details', article).forEach((details) => details.classList.add('docs-details'));
  enhanceTaskLists(article);

  $$('pre, docs-code, .docs-table-wrap, figure', article).forEach((element) => {
    element.classList.add('docs-wide');
  });

  return headings;
}

/* -------------------------------------------------------------------------- */
/* Code block controller                                                      */
/* -------------------------------------------------------------------------- */

function codeLanguage(element, code) {
  const explicit = element.getAttribute?.('lang') || element.dataset?.language || '';
  if (explicit) return explicit;
  const className = code?.className || '';
  const match = className.match(/(?:language|lang)-([\w.+-]+)/i);
  return match?.[1] || 'text';
}

function codeSource(element, code) {
  const script = element.querySelector?.('script[type="text/plain"]');
  return script?.textContent ?? code?.textContent ?? '';
}

function makeCodeHeader(element, code, source) {
  const header = document.createElement('div');
  header.className = 'docs-code-header';

  const title = document.createElement('div');
  title.className = 'docs-code-title';
  const filename = element.getAttribute?.('file') || element.dataset?.filename || element.getAttribute?.('data-filename');
  const language = codeLanguage(element, code);
  title.textContent = filename || language;

  const actions = document.createElement('div');
  actions.className = 'docs-code-actions';

  const lines = String(source).split('\n').length;
  if (lines > 28 || element.hasAttribute?.('collapsible') || element.dataset?.collapsible === 'true') {
    element.classList.add('is-collapsed');
    const expand = document.createElement('button');
    expand.type = 'button';
    expand.className = 'docs-code-action';
    expand.dataset.docsCodeExpand = '1';
    expand.textContent = 'Expand';
    actions.appendChild(expand);
  }

  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'docs-code-copy';
  copy.dataset.docsCodeCopy = '1';
  copy.innerHTML = '<i class="icon-base ti tabler-copy me-1"></i>Copy';
  actions.appendChild(copy);

  header.append(title, actions);
  return header;
}

function enhanceCodeBlocks(lifecycle) {
  const article = $('[data-docs-markdown-content]');
  if (!article) return;

  $$('docs-code', article).forEach((element) => {
    if (element.dataset.docsEnhanced === '1') return;
    element.dataset.docsEnhanced = '1';
    element.classList.add('docs-code-block', 'docs-wide');
    const code = $('pre code', element) || $('code', element);
    const source = codeSource(element, code);
    if (!$(':scope > .docs-code-header', element)) {
      element.insertBefore(makeCodeHeader(element, code, source), element.firstChild);
    }
    element.dataset.docsCodeSource = source;
  });

  $$('pre', article).forEach((pre) => {
    if (pre.closest('docs-code, .docs-code-block')) return;
    const wrapper = document.createElement('div');
    wrapper.className = 'docs-code-block docs-wide';
    wrapper.dataset.docsEnhanced = '1';
    pre.parentNode.insertBefore(wrapper, pre);
    wrapper.appendChild(pre);
    const code = $('code', pre);
    const source = code?.textContent || pre.textContent || '';
    wrapper.dataset.docsCodeSource = source;
    wrapper.insertBefore(makeCodeHeader(pre, code, source), pre);
  });

  article.addEventListener('click', async (event) => {
    const copy = event.target.closest('[data-docs-code-copy]');
    if (copy) {
      const block = copy.closest('.docs-code-block, docs-code');
      const source = block?.dataset.docsCodeSource || codeSource(block, $('code', block));
      try {
        await copyText(source);
        setTemporaryButtonLabel(copy, '<i class="icon-base ti tabler-check me-1"></i>Copied');
      } catch {
        setTemporaryButtonLabel(copy, 'Copy failed');
      }
      return;
    }

    const expand = event.target.closest('[data-docs-code-expand]');
    if (expand) {
      const block = expand.closest('.docs-code-block, docs-code');
      const collapsed = block.classList.toggle('is-collapsed');
      expand.textContent = collapsed ? 'Expand' : 'Collapse';
    }
  }, { signal: lifecycle.signal });
}

/* -------------------------------------------------------------------------- */
/* TOC controller                                                             */
/* -------------------------------------------------------------------------- */

function tocHeadingLevel(heading) {
  return Number(String(heading.tagName || 'H2').slice(1)) || 2;
}

function normalizeTocLinks(container) {
  $$('a[href^="#"]', container).forEach((link) => {
    link.classList.add('docs-toc-link');
    const target = document.getElementById(decodeURIComponent(link.hash.slice(1)));
    if (target) link.dataset.level = String(tocHeadingLevel(target));
  });
}

function buildTocFromHeadings(container, headings, depth = 3) {
  container.innerHTML = '';
  headings
    .filter((heading) => {
      const level = tocHeadingLevel(heading);
      return level >= 2 && level <= depth;
    })
    .forEach((heading) => {
      const link = document.createElement('a');
      link.className = 'docs-toc-link';
      link.dataset.level = String(tocHeadingLevel(heading));
      link.href = `#${heading.id}`;
      link.textContent = heading.textContent.replace(/\s*#?$/, '').trim();
      container.appendChild(link);
    });
}

function setupTocController(lifecycle, headings) {
  const desktop = $('#docs-toc-nav');
  const mobile = $('#docs-mobile-toc-nav');
  const offcanvas = $('#docs-offcanvas-toc-nav');
  const article = $('[data-docs-article]');
  if (!desktop || !article) return;

  const depth = Math.max(2, Math.min(4, Number(article.dataset.docsTocDepth || 3)));
  if (!desktop.querySelector('a[href^="#"]')) buildTocFromHeadings(desktop, headings, depth);
  normalizeTocLinks(desktop);

  const html = desktop.innerHTML;
  if (mobile) mobile.innerHTML = html;
  if (offcanvas) offcanvas.innerHTML = html;
  normalizeTocLinks(mobile);
  normalizeTocLinks(offcanvas);

  const links = $$('[data-docs-toc] a[href^="#"], #docs-mobile-toc-nav a[href^="#"], #docs-offcanvas-toc-nav a[href^="#"]');
  const observedHeadings = headings.filter((heading) => links.some((link) => link.hash === `#${heading.id}`));

  const tocColumn = $('[data-docs-toc]');
  const mobileDetails = $('.docs-mobile-toc');
  if (!links.length) {
    tocColumn?.classList.add('d-none');
    if (mobileDetails) mobileDetails.hidden = true;
    return;
  }

  function setActive(id) {
    if (!id) return;
    links.forEach((link) => {
      const active = decodeURIComponent(link.hash.slice(1)) === id;
      link.classList.toggle('active', active);
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }

  const calculateActive = () => {
    const offset = 150;
    let current = observedHeadings[0]?.id || '';
    for (const heading of observedHeadings) {
      if (heading.getBoundingClientRect().top <= offset) current = heading.id;
      else break;
    }
    setActive(current);
  };

  let frame = null;
  const onScroll = () => {
    if (frame !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      calculateActive();
    });
  };

  window.addEventListener('scroll', onScroll, { passive: true, signal: lifecycle.signal });
  window.addEventListener('resize', onScroll, { passive: true, signal: lifecycle.signal });

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(() => onScroll(), {
      rootMargin: '-12% 0px -72% 0px',
      threshold: [0, 1],
    });
    observedHeadings.forEach((heading) => observer.observe(heading));
    lifecycle.add(() => observer.disconnect());
  }

  document.addEventListener('click', (event) => {
    const link = event.target.closest('.docs-toc-nav a[href^="#"]');
    if (!link) return;
    const id = decodeURIComponent(link.hash.slice(1));
    const target = document.getElementById(id);
    if (!target) return;
    event.preventDefault();
    history.pushState(null, '', `#${encodeURIComponent(id)}`);
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setActive(id);
    GLOBAL.bootstrap?.Offcanvas?.getInstance?.($('#docsPageToolsOffcanvas'))?.hide?.();
  }, { signal: lifecycle.signal });

  calculateActive();
}

/* -------------------------------------------------------------------------- */
/* Reading-mode controller                                                    */
/* -------------------------------------------------------------------------- */

function defaultLayoutState(mode = 'normal') {
  const normalized = READING_MODES[mode] ? mode : 'normal';
  return { mode: normalized, ...READING_MODES[normalized] };
}

function readLayoutState() {
  const stored = safeJsonParse(safeStorageGet(STORAGE.layout, ''), null);
  if (stored && typeof stored === 'object') {
    const mode = READING_MODES[stored.mode] ? stored.mode : 'custom';
    return {
      mode,
      sidebar: stored.sidebar !== false,
      header: stored.header !== false,
      toc: stored.toc !== false,
    };
  }

  const mode = safeStorageGet(STORAGE.mode, 'normal');
  const base = defaultLayoutState(mode);
  return {
    ...base,
    sidebar: safeStorageGet(STORAGE.sidebar, base.sidebar ? 'open' : 'closed') !== 'closed',
    header: safeStorageGet(STORAGE.header, base.header ? 'open' : 'closed') !== 'closed',
    toc: safeStorageGet(STORAGE.toc, base.toc ? 'open' : 'closed') !== 'closed',
  };
}

function persistLayoutState(state) {
  safeStorageSet(STORAGE.layout, JSON.stringify(state));
  safeStorageSet(STORAGE.mode, state.mode);
  safeStorageSet(STORAGE.sidebar, state.sidebar ? 'open' : 'closed');
  safeStorageSet(STORAGE.header, state.header ? 'open' : 'closed');
  safeStorageSet(STORAGE.toc, state.toc ? 'open' : 'closed');
}

function inferMode(state) {
  for (const [mode, expected] of Object.entries(READING_MODES)) {
    if (state.sidebar === expected.sidebar && state.header === expected.header && state.toc === expected.toc) return mode;
  }
  return 'custom';
}

function applyLayoutState(state, { persist = true } = {}) {
  const normalized = {
    mode: state.mode || inferMode(state),
    sidebar: state.sidebar !== false,
    header: state.header !== false,
    toc: state.toc !== false,
  };
  if (normalized.mode !== 'custom') normalized.mode = inferMode(normalized);

  const root = document.documentElement;
  const body = document.body;
  root.dataset.docsReadingMode = normalized.mode;
  root.dataset.docsSidebarState = normalized.sidebar ? 'open' : 'closed';
  root.dataset.docsHeaderState = normalized.header ? 'open' : 'closed';
  root.dataset.docsTocState = normalized.toc ? 'open' : 'closed';
  body.dataset.docsReadingMode = normalized.mode;
  body.classList.toggle('docs-nav-collapsed', !normalized.sidebar);
  body.classList.toggle('docs-header-collapsed', !normalized.header);
  body.classList.toggle('docs-toc-collapsed', !normalized.toc);

  $$('[data-docs-reading-mode-value]').forEach((button) => {
    const active = button.dataset.docsReadingModeValue === normalized.mode;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  const map = {
    'toggle-sidebar': normalized.sidebar,
    'toggle-header': normalized.header,
    'toggle-toc': normalized.toc,
  };
  for (const [action, open] of Object.entries(map)) {
    $$(`[data-docs-action="${action}"]`).forEach((button) => {
      button.classList.toggle('active', !open);
      button.setAttribute('aria-pressed', open ? 'false' : 'true');
    });
  }

  if (persist) persistLayoutState(normalized);
  document.dispatchEvent(new CustomEvent('rawnode:docs:layout', { detail: normalized }));
  return normalized;
}

function setupReadingModeController(lifecycle) {
  let state = applyLayoutState(readLayoutState(), { persist: false });

  document.addEventListener('click', (event) => {
    const modeButton = event.target.closest('[data-docs-reading-mode-value]');
    if (modeButton) {
      event.preventDefault();
      const mode = modeButton.dataset.docsReadingModeValue;
      if (!READING_MODES[mode]) return;
      state = applyLayoutState(defaultLayoutState(mode));
      return;
    }

    const actionButton = event.target.closest('[data-docs-action]');
    if (!actionButton) return;
    const action = actionButton.dataset.docsAction;
    if (!['toggle-sidebar', 'toggle-header', 'toggle-toc'].includes(action)) return;
    event.preventDefault();

    if (action === 'toggle-sidebar') state.sidebar = !state.sidebar;
    if (action === 'toggle-header') state.header = !state.header;
    if (action === 'toggle-toc') state.toc = !state.toc;
    state.mode = inferMode(state);
    state = applyLayoutState(state);
  }, { signal: lifecycle.signal });

  return {
    get state() { return { ...state }; },
    setMode(mode) {
      if (READING_MODES[mode]) state = applyLayoutState(defaultLayoutState(mode));
      return { ...state };
    },
    reset() {
      state = applyLayoutState(defaultLayoutState('normal'));
      return { ...state };
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Page actions and mobile page tools                                          */
/* -------------------------------------------------------------------------- */

function syncMobilePageTools() {
  const target = $('#docs-offcanvas-meta');
  if (!target) return;

  const fragments = [
    $('.docs-toc-column .docs-page-meta'),
    $('.docs-toc-column .docs-related-links'),
    $('.docs-toc-column .docs-tags'),
  ].filter(Boolean);

  if (!fragments.length) return;
  target.innerHTML = '';
  fragments.forEach((fragment) => target.appendChild(fragment.cloneNode(true)));
}

function setupPageActions(lifecycle) {
  syncMobilePageTools();

  document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-docs-action]');
    if (!button) return;
    const action = button.dataset.docsAction;

    if (action === 'copy-link') {
      event.preventDefault();
      try {
        await copyText(window.location.href);
        setTemporaryButtonLabel(button, '<i class="icon-base ti tabler-check me-1"></i>Copied');
      } catch {
        setTemporaryButtonLabel(button, 'Copy failed');
      }
    }

    if (action === 'print') {
      event.preventDefault();
      window.print();
    }
  }, { signal: lifecycle.signal });

  const mobileButton = $('[data-docs-mobile-tools-open]');
  mobileButton?.addEventListener('click', () => {
    const element = $('#docsPageToolsOffcanvas');
    if (!element) return;
    if (GLOBAL.bootstrap?.Offcanvas) {
      GLOBAL.bootstrap.Offcanvas.getOrCreateInstance(element).show();
    }
  }, { signal: lifecycle.signal });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    closeVuexyMobileMenu();

    const tools = $('#docsPageToolsOffcanvas');
    if (tools && GLOBAL.bootstrap?.Offcanvas) {
      GLOBAL.bootstrap.Offcanvas.getInstance(tools)?.hide?.();
    }
  }, { signal: lifecycle.signal });
}

/* -------------------------------------------------------------------------- */
/* Search controller                                                          */
/* -------------------------------------------------------------------------- */

function renderSearchResults(container, results, query) {
  if (!container) return [];
  if (!results.length) {
    container.innerHTML = `<div class="docs-search-empty p-5 text-center text-body-secondary">
      <i class="icon-base ti tabler-search-off icon-xl mb-3"></i>
      <p class="mb-1 fw-medium text-heading">No results for “${escapeHtml(query)}”</p>
      <small>Try a module name, API method, CLI command, event, or configuration key.</small>
    </div>`;
    return [];
  }

  const grouped = new Map();
  results.forEach((item) => {
    const group = item.group || item.section || item.type || 'Documentation';
    if (!grouped.has(group)) grouped.set(group, []);
    grouped.get(group).push(item);
  });

  let html = '';
  for (const [group, items] of grouped) {
    html += `<div class="docs-search-group-title">${escapeHtml(group)}</div>`;
    for (const item of items) {
      html += `<a class="docs-search-result" href="${escapeHtml(item.url || item.href || '#')}">
        <span class="docs-search-result-icon"><i class="icon-base ti ${escapeHtml(item.icon || 'tabler-file-text')}"></i></span>
        <span class="min-w-0 flex-grow-1">
          <span class="docs-search-result-title d-block">${escapeHtml(item.title || item.label || 'Untitled')}</span>
          <span class="docs-search-result-subtitle d-block text-truncate">${escapeHtml(item.subtitle || item.description || item.path || '')}</span>
        </span>
      </a>`;
    }
  }
  container.innerHTML = html;
  return $$('.docs-search-result', container);
}

function navigateTo(url) {
  const href = String(url || '').trim();
  if (!href) return;
  const navigator = GLOBAL.RawNode?.sdspa || GLOBAL.RawNodeSDSPA || GLOBAL.rawnodeSDSPA;
  if (navigator?.navigate) {
    try {
      navigator.navigate(href);
      return;
    } catch {}
  }
  window.location.assign(href);
}

function setupSearchController(lifecycle) {
  const modalElement = $('#docsSearchModal');
  const input = $('#docs-search-input');
  const resultsElement = $('#docs-search-results');
  if (!modalElement || !input || !resultsElement) return;

  const endpoint = input.dataset.searchUrl || '/docs/search';
  let results = [];
  let activeIndex = -1;
  let requestController = null;

  function open() {
    if (GLOBAL.bootstrap?.Modal) GLOBAL.bootstrap.Modal.getOrCreateInstance(modalElement).show();
    else modalElement.classList.add('show');
    setTimeout(() => input.focus(), 90);
  }

  function close() {
    GLOBAL.bootstrap?.Modal?.getInstance?.(modalElement)?.hide?.();
  }

  function setActive(index) {
    if (!results.length) return;
    activeIndex = Math.max(0, Math.min(index, results.length - 1));
    results.forEach((result, i) => result.classList.toggle('active', i === activeIndex));
    results[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }

  const runSearch = debounce(async () => {
    const query = input.value.trim();
    activeIndex = -1;
    if (!query) {
      resultsElement.innerHTML = `<div class="docs-search-empty p-5 text-center text-body-secondary">
        <i class="icon-base ti tabler-command icon-xl mb-3"></i>
        <p class="mb-1 fw-medium text-heading">Search the RawNode documentation</p>
        <small>Try “routing”, “Model.query”, “make:controller”, or “ACCESS_GUARD”.</small>
      </div>`;
      results = [];
      return;
    }

    requestController?.abort();
    requestController = new AbortController();
    lifecycle.add(() => requestController?.abort());
    resultsElement.innerHTML = '<div class="p-5 text-center text-body-secondary"><span class="spinner-border spinner-border-sm me-2"></span>Searching…</div>';

    try {
      const url = new URL(endpoint, window.location.origin);
      url.searchParams.set('q', query);
      url.searchParams.set('limit', '30');
      const response = await fetch(url, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        signal: requestController.signal,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.ok === false) throw new Error(payload.message || `Search failed (${response.status})`);
      const data = Array.isArray(payload.data) ? payload.data : (Array.isArray(payload.results) ? payload.results : []);
      results = renderSearchResults(resultsElement, data, query);
    } catch (error) {
      if (error.name === 'AbortError') return;
      resultsElement.innerHTML = `<div class="alert alert-danger m-4 mb-0">${escapeHtml(error.message || 'Could not search the documentation.')}</div>`;
      results = [];
    }
  }, 180);

  $$('[data-docs-search-trigger]').forEach((trigger) => {
    trigger.addEventListener('click', open, { signal: lifecycle.signal });
  });

  input.addEventListener('input', runSearch, { signal: lifecycle.signal });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive(activeIndex + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(activeIndex - 1);
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault();
      navigateTo(results[activeIndex]?.href);
      close();
    }
  }, { signal: lifecycle.signal });

  resultsElement.addEventListener('click', (event) => {
    const result = event.target.closest('.docs-search-result');
    if (!result) return;
    event.preventDefault();
    close();
    navigateTo(result.href);
  }, { signal: lifecycle.signal });

  document.addEventListener('keydown', (event) => {
    const shortcut = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';
    const slash = event.key === '/' && !isEditableTarget(event.target);
    if (shortcut || slash) {
      event.preventDefault();
      open();
    }
  }, { signal: lifecycle.signal });
}

/* -------------------------------------------------------------------------- */
/* Version controller                                                         */
/* -------------------------------------------------------------------------- */

function setupVersionController() {
  const current = $('meta[name="docs-version"]')?.content || '1.x';
  $$('[data-docs-version-value]').forEach((link) => {
    const active = link.dataset.docsVersionValue === current;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'true');
  });
  const label = $('[data-docs-version-label]');
  if (label) label.textContent = `Version ${current}`;
}

/* -------------------------------------------------------------------------- */
/* Boot and SDSPA lifecycle                                                   */
/* -------------------------------------------------------------------------- */

let activeLifecycle = null;
let activeContext = null;
let scheduled = null;

function articleForContext(context = {}) {
  const target = context?.targetElement || context?.target || null;
  if (target?.matches?.('[data-docs-article]')) return target;
  return target?.querySelector?.('[data-docs-article]') || $('[data-docs-article]');
}

function destroyRuntime() {
  activeLifecycle?.destroy();
  activeLifecycle = null;
  activeContext = null;
}

function safeBootStep(name, fn, fallback = null) {
  try {
    const value = fn();
    return value === undefined ? fallback : value;
  } catch (error) {
    console.error(`[RawNode Docs] ${name} failed.`, error);
    try {
      document.dispatchEvent(new CustomEvent('rawnode:docs:error', {
        detail: { step: name, error },
      }));
    } catch {}
    return fallback;
  }
}

function boot(context = {}) {
  const root = articleForContext(context);
  if (!root) return null;

  destroyRuntime();
  const lifecycle = new Lifecycle();
  activeLifecycle = lifecycle;
  activeContext = context;

  // Enhancement is deliberately first and synchronous. Optional sidebar,
  // search, or theme controllers may fail without leaving raw Markdown tables
  // or code blocks behind.
  safeBootStep('skin', applyDocsSkinFromDocument);
  const headings = safeBootStep('article enhancement', enhanceArticle, []);
  safeBootStep('code blocks', () => enhanceCodeBlocks(lifecycle));

  safeBootStep('theme controller', () => setupThemeController(lifecycle));
  safeBootStep('sidebar controller', () => setupSidebarController(lifecycle));
  safeBootStep('version controller', setupVersionController);
  safeBootStep('table of contents', () => setupTocController(lifecycle, headings));
  const reading = safeBootStep(
    'reading mode controller',
    () => setupReadingModeController(lifecycle),
    null,
  );
  safeBootStep('page actions', () => setupPageActions(lifecycle));
  safeBootStep('search controller', () => setupSearchController(lifecycle));

  try {
    GLOBAL.RawNodeDocsCode?.refresh?.(root);
  } catch (error) {
    console.warn('[RawNode Docs] DocsCode refresh failed.', error);
  }

  const article = $('[data-docs-markdown-content]');
  const result = {
    headings: headings.length,
    tables: article?.querySelectorAll?.('.docs-table-wrap table.docs-table').length || 0,
    codeBlocks: article?.querySelectorAll?.('.docs-code-block, docs-code').length || 0,
  };

  const api = {
    version: RUNTIME_VERSION,
    boot,
    mount,
    unmount,
    destroy: destroyRuntime,
    applyTheme,
    get theme() { return readThemePreference(); },
    get layout() { return reading?.state || readLayoutState(); },
    setReadingMode: (mode) => reading?.setMode(mode),
    resetReadingMode: () => reading?.reset(),
    refresh: () => scheduleBoot(),
    result,
  };

  GLOBAL[RUNTIME_KEY] = api;
  document.dispatchEvent(new CustomEvent('rawnode:docs:ready', {
    detail: { ...api, context, result },
  }));

  return result;
}

async function mount(context = {}) {
  if (!articleForContext(context)) return null;

  // The SDSPA runtime commits the destination DOM only after critical styles
  // are ready. No timeout or synthetic DOMContentLoaded event is required.
  const result = boot(context);

  // Upgrade custom elements synchronously when possible. Browser module loading
  // is awaited by SDSPA before this mount hook runs.
  try {
    const scope = context?.targetElement || context?.target || document;
    customElements?.upgrade?.(scope);
    GLOBAL.RawNodeDocsCode?.refresh?.(scope);
  } catch {}

  return () => unmount(context);
}

async function unmount(_context = {}) {
  destroyRuntime();
}

function scheduleBoot() {
  if (scheduled !== null) return;
  scheduled = queueMicrotask(() => {
    scheduled = null;
    if (document.readyState === 'loading') return;
    boot({
      initial: true,
      target: document.querySelector('#app') || document,
      targetElement: document.querySelector('#app') || document,
      destinationUrl: window.location.href,
    });
  });
}

function registerWithSdspa() {
  const definition = {
    priority: 100,
    match: (context) => Boolean(articleForContext(context)),
    mount,
    unmount,
  };

  const RawNode = GLOBAL.RawNode = GLOBAL.RawNode || {};
  const runtime = RawNode.sdspa;

  if (runtime?.registerPageModule) {
    runtime.registerPageModule('docs', definition);
    return;
  }

  if (runtime?.registerInitializer) {
    runtime.registerInitializer('docs', definition);
    return;
  }

  // Register into the shared map even when the SDSPA runtime has not executed
  // yet. The runtime adopts this map on startup, so script ordering is no
  // longer a hidden requirement.
  const registry = RawNode.__rawnodeSdspaPageModules instanceof Map
    ? RawNode.__rawnodeSdspaPageModules
    : new Map();
  RawNode.__rawnodeSdspaPageModules = registry;
  registry.set('docs', definition);

  const pending = RawNode.__pendingSdspaInitializers = RawNode.__pendingSdspaInitializers || [];
  if (!pending.some(([name]) => name === 'docs')) {
    pending.push(['docs', definition]);
  }
}

function bindGlobalLifecycleEvents() {
  const previous = GLOBAL[MODULE_KEY];
  if (previous?.bound && Number(previous.version || 0) >= RUNTIME_VERSION) {
    if (document.readyState !== 'loading') scheduleBoot();
    return;
  }

  try { previous?.dispose?.(); } catch {}

  const abortController = new AbortController();
  const state = {
    bound: true,
    version: RUNTIME_VERSION,
    abortController,
    dispose() {
      abortController.abort();
      destroyRuntime();
    },
  };
  GLOBAL[MODULE_KEY] = state;

  // These are compatibility fallbacks. The primary path is the awaited SDSPA
  // initializer contract registered above.
  SDSPA_EVENTS.forEach((name) => {
    document.addEventListener(name, scheduleBoot, { signal: abortController.signal });
  });
  window.addEventListener('pageshow', scheduleBoot, { signal: abortController.signal });
  document.addEventListener('DOMContentLoaded', scheduleBoot, {
    once: true,
    signal: abortController.signal,
  });

  if (document.readyState !== 'loading') scheduleBoot();
}

registerWithSdspa();
bindGlobalLifecycleEvents();

/*
 * Canonical RawNode SDSPA page-module contract.
 *
 * The file remains safe to load directly as a persistent documentation
 * runtime, while IntegrationManager can import the same URL and await these
 * lifecycle hooks for every committed documentation page.
 */
export { boot, mount, unmount };
export default Object.freeze({
  version: RUNTIME_VERSION,
  boot,
  mount,
  unmount,
  destroy: destroyRuntime,
});
