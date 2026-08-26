'use strict';

const DOCS_RUNTIME_KEY = '__rawnodeDocsRuntime';

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/<[^>]+>/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'section';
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
    const url = new URL(value, window.location.origin);
    let path = url.pathname.replace(/\/+$/, '') || '/';
    return decodeURIComponent(path);
  } catch {
    return String(value || '').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  }
}

function activateSidebar() {
  const current = normalizePath(window.location.href);
  const links = [...document.querySelectorAll('[data-docs-sidebar-menu] a.menu-link[href]')];
  let best = null;

  for (const link of links) {
    const href = link.getAttribute('href') || '';
    if (!href || href.startsWith('javascript:') || href.startsWith('#')) continue;

    const path = normalizePath(href);
    const exact = path === current;
    const prefix = current.startsWith(`${path}/`);

    if (exact || prefix) {
      if (!best || path.length > best.path.length || exact) best = { link, path, exact };
    }
  }

  document.querySelectorAll('#layout-menu .menu-item.active').forEach((item) => item.classList.remove('active'));
  document.querySelectorAll('#layout-menu .menu-item.open').forEach((item) => item.classList.remove('open'));

  if (!best) return;

  const item = best.link.closest('.menu-item');
  item?.classList.add('active');

  let parent = item?.parentElement?.closest('.menu-item');
  while (parent) {
    parent.classList.add('active', 'open');
    parent = parent.parentElement?.closest('.menu-item');
  }

  best.link.setAttribute('aria-current', 'page');
  best.link.scrollIntoView?.({ block: 'nearest' });
}

function uniqueHeadingId(heading, used) {
  const base = heading.id || slugify(heading.textContent);
  let id = base;
  let n = 2;
  while (used.has(id)) id = `${base}-${n++}`;
  used.add(id);
  heading.id = id;
  return id;
}

function buildToc() {
  const article = document.querySelector('[data-docs-article] .docs-article-content');
  const desktop = document.querySelector('#docs-toc-nav');
  const mobile = document.querySelector('#docs-mobile-toc-nav');
  if (!article || !desktop || !mobile) return;

  const custom = desktop.children.length > 0;
  if (custom) {
    mobile.innerHTML = desktop.innerHTML;
    return;
  }

  const headings = [...article.querySelectorAll('h2, h3')].filter((heading) => !heading.closest('[data-docs-no-toc]'));
  const used = new Set();
  const fragment = document.createDocumentFragment();

  for (const heading of headings) {
    const id = uniqueHeadingId(heading, used);
    if (!heading.querySelector('.docs-heading-anchor')) {
      const anchor = document.createElement('a');
      anchor.className = 'docs-heading-anchor';
      anchor.href = `#${encodeURIComponent(id)}`;
      anchor.setAttribute('aria-label', `Link to ${heading.textContent.trim()}`);
      anchor.textContent = '#';
      heading.append(anchor);
    }

    const link = document.createElement('a');
    link.className = 'docs-toc-link';
    link.dataset.level = heading.tagName === 'H3' ? '3' : '2';
    link.href = `#${encodeURIComponent(id)}`;
    link.textContent = heading.childNodes[0]?.textContent?.trim() || heading.textContent.trim();
    fragment.append(link);
  }

  desktop.replaceChildren(fragment);
  mobile.innerHTML = desktop.innerHTML;
  observeHeadings(headings);
}

function observeHeadings(headings) {
  if (!('IntersectionObserver' in window) || headings.length === 0) return;
  window[DOCS_RUNTIME_KEY]?.tocObserver?.disconnect?.();

  const observer = new IntersectionObserver((entries) => {
    const visible = entries
      .filter((entry) => entry.isIntersecting)
      .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];

    if (!visible) return;
    const id = visible.target.id;
    document.querySelectorAll('.docs-toc-link').forEach((link) => {
      const active = decodeURIComponent((link.hash || '').slice(1)) === id;
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });
  }, { rootMargin: '-15% 0px -70% 0px', threshold: [0, 1] });

  headings.forEach((heading) => observer.observe(heading));
  window[DOCS_RUNTIME_KEY].tocObserver = observer;
}

function enhanceCodeBlocks() {
  document.querySelectorAll('.docs-article-content pre').forEach((pre) => {
    if (pre.closest('.docs-code-block')) return;

    const wrapper = document.createElement('div');
    wrapper.className = 'docs-code-block';
    const header = document.createElement('div');
    header.className = 'docs-code-header';

    const filename = pre.dataset.filename || pre.querySelector('code')?.dataset.filename || '';
    const label = document.createElement('span');
    label.textContent = filename || pre.querySelector('code')?.className?.replace(/^language-/, '') || 'code';

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'docs-code-copy';
    button.innerHTML = '<i class="icon-base ti tabler-copy me-1"></i>Copy';
    button.addEventListener('click', async () => {
      const text = pre.textContent || '';
      try {
        await navigator.clipboard.writeText(text);
        button.innerHTML = '<i class="icon-base ti tabler-check me-1"></i>Copied';
        setTimeout(() => { button.innerHTML = '<i class="icon-base ti tabler-copy me-1"></i>Copy'; }, 1600);
      } catch {
        const range = document.createRange();
        range.selectNodeContents(pre);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
    });

    header.append(label, button);
    pre.parentNode.insertBefore(wrapper, pre);
    wrapper.append(header, pre);
  });
}

function groupResults(items) {
  const groups = new Map();
  for (const item of items) {
    const group = item.group || item.section || item.type || 'Documentation';
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(item);
  }
  return groups;
}

function renderSearchResults(items, query) {
  const root = document.querySelector('#docs-search-results');
  if (!root) return;

  if (!query) {
    root.innerHTML = `
      <div class="docs-search-empty p-5 text-center text-body-secondary">
        <i class="icon-base ti tabler-command icon-xl mb-3"></i>
        <p class="mb-1 fw-medium text-heading">Search the RawNode documentation</p>
        <small>Try “routing”, “Model.query”, “make:controller”, or “ACCESS_GUARD”.</small>
      </div>`;
    return;
  }

  if (!items.length) {
    root.innerHTML = `
      <div class="docs-search-empty p-5 text-center text-body-secondary">
        <i class="icon-base ti tabler-file-search icon-xl mb-3"></i>
        <p class="mb-1 fw-medium text-heading">No results for “${escapeHtml(query)}”</p>
        <small>Try a module name, API method, CLI command, or configuration key.</small>
      </div>`;
    return;
  }

  const groups = groupResults(items);
  root.innerHTML = [...groups.entries()].map(([name, rows]) => `
    <section class="docs-search-group">
      <div class="docs-search-group-title">${escapeHtml(name)}</div>
      ${rows.map((item) => `
        <a class="docs-search-result" href="${escapeHtml(item.url || item.href || '#')}">
          <span class="badge bg-label-primary rounded p-2 align-self-start">
            <i class="icon-base ti ${escapeHtml(item.icon || 'tabler-file-text')}"></i>
          </span>
          <span class="min-w-0">
            <span class="docs-search-result-title d-block">${escapeHtml(item.title || item.name || '')}</span>
            <span class="docs-search-result-subtitle d-block text-truncate">${escapeHtml(item.subtitle || item.description || item.path || '')}</span>
          </span>
        </a>`).join('')}
    </section>`).join('');
}

function setupSearch(abortController) {
  const modalEl = document.querySelector('#docsSearchModal');
  const input = document.querySelector('#docs-search-input');
  if (!modalEl || !input || !window.bootstrap?.Modal) return;

  const modal = window.bootstrap.Modal.getOrCreateInstance(modalEl);
  let timer = null;
  let requestController = null;

  const open = () => {
    modal.show();
    setTimeout(() => input.focus(), 120);
  };

  document.querySelectorAll('[data-docs-search-trigger]').forEach((trigger) => {
    trigger.addEventListener('click', open, { signal: abortController.signal });
  });

  document.addEventListener('keydown', (event) => {
    const target = event.target;
    const typing = target?.matches?.('input, textarea, select, [contenteditable="true"]');
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      open();
    } else if (!typing && event.key === '/') {
      event.preventDefault();
      open();
    }
  }, { signal: abortController.signal });

  input.addEventListener('input', () => {
    clearTimeout(timer);
    const query = input.value.trim();
    if (!query) return renderSearchResults([], '');

    timer = setTimeout(async () => {
      requestController?.abort();
      requestController = new AbortController();
      const url = new URL(input.dataset.searchUrl || '/docs/search', window.location.origin);
      url.searchParams.set('q', query);
      url.searchParams.set('limit', '30');

      try {
        const response = await fetch(url, {
          credentials: 'same-origin',
          headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          signal: requestController.signal,
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || result.ok === false) throw new Error(result.message || `Search failed (${response.status})`);
        renderSearchResults(result.data || result.results || [], query);
      } catch (error) {
        if (error.name === 'AbortError') return;
        renderSearchResults([], query);
      }
    }, 160);
  }, { signal: abortController.signal });

  modalEl.addEventListener('hidden.bs.modal', () => {
    input.value = '';
    renderSearchResults([], '');
  }, { signal: abortController.signal });
}

function setupSearchResultNavigation(abortController) {
  document.addEventListener('click', (event) => {
    const link = event.target.closest('.docs-search-result');
    if (!link) return;
    window.bootstrap?.Modal?.getInstance?.(document.querySelector('#docsSearchModal'))?.hide?.();
  }, { signal: abortController.signal });
}

function boot() {
  const existing = window[DOCS_RUNTIME_KEY];
  existing?.abortController?.abort?.();
  existing?.tocObserver?.disconnect?.();

  const abortController = new AbortController();
  window[DOCS_RUNTIME_KEY] = { abortController, tocObserver: null, bootedAt: Date.now() };

  activateSidebar();
  buildToc();
  enhanceCodeBlocks();
  setupSearch(abortController);
  setupSearchResultNavigation(abortController);
}

function scheduleBoot() {
  if (typeof queueMicrotask === 'function') queueMicrotask(boot);
  else setTimeout(boot, 0);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', scheduleBoot, { once: true });
} else {
  scheduleBoot();
}

for (const eventName of [
  'raw:page',
  'raw:updated',
  'rawnode:page:load',
  'rawnode:sdspa:page:load',
]) {
  document.addEventListener(eventName, scheduleBoot);
}