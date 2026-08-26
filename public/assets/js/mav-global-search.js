/**
 * Mama Africa VIP Global Search
 * Uses the Vuexy/Algolia autocomplete container in layouts/app.rnv, but reads
 * live RawNode data from /admin/search instead of static search JSON files.
 */
'use strict';

(() => {
  const D = document;
  const G = window;

  const DEFAULT_ENDPOINT = '/admin/search';
  const STORAGE_KEY = 'mav:global-search:recent';
  const MAX_RECENT = 8;

  function qs(selector, root = D) {
    try { return root.querySelector(selector); } catch { return null; }
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  }

  function endpointUrl(base, params = {}) {
    const url = new URL(base || DEFAULT_ENDPOINT, G.location.origin);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
    }
    url.searchParams.set('_', Date.now().toString(36));
    return url.pathname + url.search;
  }

  function readRecent() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function remember(item) {
    if (!item || !item.url || !item.title) return;
    const next = [item, ...readRecent().filter((row) => row.url !== item.url)].slice(0, MAX_RECENT);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
  }

  async function fetchSearch(endpoint, query) {
    const response = await fetch(endpointUrl(endpoint, { q: query || '', limit: 8 }), {
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
      credentials: 'same-origin',
      cache: 'no-store',
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok === false) {
      throw Object.assign(new Error(result.message || `Search failed (${response.status})`), { response, result });
    }
    return result;
  }

  function iconHtml(item) {
    if (item.image) {
      return `<span class="avatar avatar-sm me-3"><img src="${escapeHtml(item.image)}" alt="" class="rounded" width="34" height="34" loading="lazy"></span>`;
    }

    return `<span class="avatar avatar-sm me-3"><span class="avatar-initial rounded bg-label-primary"><i class="icon-base ti ${escapeHtml(item.icon || 'tabler-search')} icon-18px"></i></span></span>`;
  }

  function itemTemplate(item, html) {
    return html`<a class="d-flex align-items-center px-4 py-3 text-reset" href="${item.url}">
      <span dangerouslySetInnerHTML="${{ __html: iconHtml(item) }}"></span>
      <span class="flex-grow-1 min-w-0">
        <span class="d-flex align-items-center justify-content-between gap-2">
          <span class="fw-medium text-heading text-truncate">${item.title}</span>
          ${item.meta ? html`<small class="text-body-secondary text-nowrap">${item.meta}</small>` : ''}
        </span>
        ${item.subtitle ? html`<small class="d-block text-body-secondary text-truncate">${item.subtitle}</small>` : ''}
      </span>
      ${item.badge ? html`<span class="badge bg-label-secondary ms-3">${item.badge}</span>` : ''}
    </a>`;
  }

  function fallbackItemTemplate(item) {
    return `<a class="d-flex align-items-center px-4 py-3 text-reset" href="${escapeHtml(item.url)}">
      ${iconHtml(item)}
      <span class="flex-grow-1 min-w-0">
        <span class="d-flex align-items-center justify-content-between gap-2">
          <span class="fw-medium text-heading text-truncate">${escapeHtml(item.title)}</span>
          ${item.meta ? `<small class="text-body-secondary text-nowrap">${escapeHtml(item.meta)}</small>` : ''}
        </span>
        ${item.subtitle ? `<small class="d-block text-body-secondary text-truncate">${escapeHtml(item.subtitle)}</small>` : ''}
      </span>
      ${item.badge ? `<span class="badge bg-label-secondary ms-3">${escapeHtml(item.badge)}</span>` : ''}
    </a>`;
  }

  function navigate(item) {
    remember(item);
    const url = item?.url || '#';
    if (!url || url === '#') return;

    const closeButton = qs('.aa-DetachedCancelButton');
    try { closeButton?.click?.(); } catch {}

    if (G.RawNode?.sdspa?.navigate && url.startsWith('/')) {
      G.RawNode.sdspa.navigate(url).catch(() => { G.location.href = url; });
      return;
    }

    G.location.href = url;
  }

  function initAutocomplete(container, endpoint) {
    if (container.dataset.mavSearchBooted === '1') return;
    container.dataset.mavSearchBooted = '1';

    if (typeof G.autocomplete !== 'function') {
      initFallback(container, endpoint);
      return;
    }

    G.autocomplete({
      container,
      placeholder: container.dataset.placeholder || 'Search Mama Africa [CTRL + K]',
      openOnFocus: true,
      detachedMediaQuery: '',
      classNames: {
        detachedContainer: 'd-flex flex-column mav-global-search-detached',
        detachedFormContainer: 'd-flex align-items-center justify-content-between border-bottom',
        form: 'd-flex align-items-center',
        input: 'search-control border-none',
        detachedCancelButton: 'btn-search-close',
        panel: 'flex-grow content-wrapper overflow-hidden position-relative',
        panelLayout: 'h-100',
        clearButton: 'd-none',
        item: 'd-block',
      },
      onStateChange({ state, setQuery }) {
        if (state.isOpen) {
          document.body.style.overflow = 'hidden';
          document.body.style.paddingRight = 'var(--bs-scrollbar-width)';
          const cancelIcon = qs('.aa-DetachedCancelButton');
          if (cancelIcon) cancelIcon.innerHTML = '<span class="text-body-secondary">[esc]</span> <span class="icon-base icon-md ti tabler-x text-heading"></span>';
          if (!G.autoCompletePS && G.PerfectScrollbar) {
            const panel = qs('.aa-Panel');
            if (panel) G.autoCompletePS = new G.PerfectScrollbar(panel);
          }
        } else {
          if (state.status === 'idle' && state.query) setQuery('');
          document.body.style.overflow = '';
          document.body.style.paddingRight = '';
        }
      },
      async getSources({ query }) {
        let payload;
        try {
          payload = await fetchSearch(endpoint, query);
        } catch (err) {
          console.error('[Mama Africa Search] failed:', err.result || err);
          return [{
            sourceId: 'error',
            getItems: () => [{ title: err.message || 'Search failed', subtitle: 'Please try again.', url: '#', icon: 'tabler-alert-circle', section: 'Error' }],
            templates: {
              header({ html }) { return html`<span class="search-headings">Search Error</span>`; },
              item({ item, html }) { return itemTemplate(item, html); },
            },
          }];
        }

        const groups = payload.groups || {};
        const entries = Object.entries(groups).filter(([, items]) => Array.isArray(items) && items.length);
        const sourceEntries = entries.length ? entries : [['Results', payload.data || []]];

        return sourceEntries.map(([section, items]) => ({
          sourceId: `mav-${section.toLowerCase().replace(/\W+/g, '-')}`,
          getItems: () => items,
          getItemUrl({ item }) { return item.url; },
          onSelect({ item, event }) {
            event?.preventDefault?.();
            navigate(item);
          },
          templates: {
            header({ items, html }) {
              if (!items.length) return null;
              return html`<span class="search-headings">${section}</span>`;
            },
            item({ item, html }) { return itemTemplate(item, html); },
          },
        }));
      },
      render({ render, html, children, state }, root) {
        if (!state.query && !children?.length) {
          const recent = readRecent();
          render(html`<div class="p-5 p-lg-8">
            <div class="mb-4">
              <h6 class="mb-1">Mama Africa Search</h6>
              <small class="text-body-secondary">Find products, orders, tasks, calendar events, users, and pages.</small>
            </div>
            ${recent.length ? html`<div class="mb-4"><span class="search-headings">Recent</span>${recent.map((item) => html`<div class="aa-Item">${itemTemplate(item, html)}</div>`)}</div>` : ''}
            <div class="text-body-secondary small">Type at least one word, or press <kbd>Ctrl</kbd> + <kbd>K</kbd>.</div>
          </div>`, root);
          return;
        }

        render(children, root);
        try { G.autoCompletePS?.update?.(); } catch {}
      },
    });
  }

  function initFallback(container, endpoint) {
    const wrapper = document.createElement('div');
    wrapper.className = 'mav-search-fallback position-relative';
    wrapper.innerHTML = `<input type="search" class="form-control form-control-sm" placeholder="Search Mama Africaâ€¦" aria-label="Search Mama Africa"><div class="dropdown-menu show d-none w-100 mt-2 p-0 overflow-hidden"></div>`;
    container.replaceChildren(wrapper);

    const input = qs('input', wrapper);
    const menu = qs('.dropdown-menu', wrapper);
    let timer = null;

    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const q = input.value.trim();
        if (!q) { menu.classList.add('d-none'); return; }
        try {
          const payload = await fetchSearch(endpoint, q);
          const rows = payload.data || [];
          menu.innerHTML = rows.length ? rows.map(fallbackItemTemplate).join('') : '<div class="p-3 text-body-secondary">No results</div>';
          menu.classList.remove('d-none');
        } catch (err) {
          menu.innerHTML = `<div class="p-3 text-danger">${escapeHtml(err.message || 'Search failed')}</div>`;
          menu.classList.remove('d-none');
        }
      }, 180);
    });

    menu.addEventListener('click', (event) => {
      const link = event.target.closest('a[href]');
      if (!link) return;
      const item = { title: link.textContent.trim(), url: link.getAttribute('href') };
      navigate(item);
    });
  }

  function boot() {
    const container = qs('#rn-global-search') || qs('#autocomplete');
    if (!container) return;
    const endpoint = container.dataset.searchUrl || DEFAULT_ENDPOINT;
    initAutocomplete(container, endpoint);
  }

  function openSearchShortcut(event) {
    if (!((event.ctrlKey || event.metaKey) && String(event.key || '').toLowerCase() === 'k')) return;
    event.preventDefault();
    const btn = qs('.aa-DetachedSearchButton');
    if (btn) btn.click();
    else qs('#rn-global-search input, #autocomplete input')?.focus?.();
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot, { once: true });
  else queueMicrotask(boot);

  D.addEventListener('rawnode:sdspa:success', boot);
  D.addEventListener('rawnode:sdspa:assets:loaded', boot);
  D.addEventListener('raw:updated', boot);
  D.addEventListener('keydown', openSearchShortcut);
})();