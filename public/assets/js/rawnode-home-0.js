'use strict';

(() => {
  const root = document.documentElement;
  const body = document.body;
  if (!body?.matches?.('[data-rn-home]')) return;

  const abort = new AbortController();
  const { signal } = abort;
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];

  const THEME_KEY = 'rawnode-docs-theme';
  const SYSTEM_QUERY = window.matchMedia?.('(prefers-color-scheme: dark)');
  const themeIcons = {
    light: 'sun',
    dark: 'moon-stars',
    system: 'device-desktop-analytics',
  };

  function selectedTheme() {
    return localStorage.getItem(THEME_KEY) || 'dark';
  }

  function effectiveTheme(preference) {
    if (preference !== 'system') return preference;
    return SYSTEM_QUERY?.matches ? 'dark' : 'light';
  }

  function applyTheme(preference, persist = true) {
    const selected = ['light', 'dark', 'system'].includes(preference) ? preference : 'dark';
    const effective = effectiveTheme(selected);

    if (persist) localStorage.setItem(THEME_KEY, selected);
    root.setAttribute('data-bs-theme', effective);

    const meta = $('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute(
        'content',
        effective === 'dark'
          ? meta.dataset.themeColorDark || '#0c121c'
          : meta.dataset.themeColorLight || '#f4f7f5',
      );
    }

    $$('[data-bs-theme-value]').forEach((button) => {
      const active = button.dataset.bsThemeValue === selected;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    const icon = $('.theme-icon-active');
    if (icon) {
      icon.className = `icon-base ti tabler-${themeIcons[selected]} theme-icon-active`;
      icon.dataset.icon = themeIcons[selected];
    }
  }

  applyTheme(selectedTheme(), false);

  document.addEventListener(
    'click',
    (event) => {
      const button = event.target.closest('[data-bs-theme-value]');
      if (!button) return;
      event.preventDefault();
      applyTheme(button.dataset.bsThemeValue, true);
    },
    { signal },
  );

  SYSTEM_QUERY?.addEventListener?.(
    'change',
    () => {
      if (selectedTheme() === 'system') applyTheme('system', false);
    },
    { signal },
  );

  function activateCodeTab(name) {
    $$('[data-code-tab]').forEach((button) => {
      const active = button.dataset.codeTab === name;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });

    $$('[data-code-panel]').forEach((panel) => {
      const active = panel.dataset.codePanel === name;
      panel.classList.toggle('active', active);
      panel.hidden = !active;
    });
  }

  document.addEventListener(
    'click',
    (event) => {
      const tab = event.target.closest('[data-code-tab]');
      if (tab) {
        event.preventDefault();
        activateCodeTab(tab.dataset.codeTab);
        return;
      }

      const copy = event.target.closest('[data-copy-code]');
      if (copy) {
        event.preventDefault();
        const panel = copy.closest('[data-code-panel]');
        const code = panel?.querySelector('code')?.innerText || '';
        if (!code) return;

        navigator.clipboard?.writeText(code).then(() => {
          const original = copy.innerHTML;
          copy.innerHTML = '<i class="icon-base ti tabler-check"></i> Copied';
          setTimeout(() => {
            copy.innerHTML = original;
          }, 1400);
        }).catch(() => {});
      }
    },
    { signal },
  );

  const modalElement = $('#rnHomeSearchModal');
  const searchInput = $('#rnHomeSearchInput');
  const resultsElement = $('#rnHomeSearchResults');
  const searchModal = modalElement && window.bootstrap?.Modal
    ? window.bootstrap.Modal.getOrCreateInstance(modalElement)
    : null;
  let searchTimer = null;
  let searchController = null;

  function openSearch() {
    searchModal?.show();
    setTimeout(() => searchInput?.focus(), 120);
  }

  document.addEventListener(
    'click',
    (event) => {
      const trigger = event.target.closest('[data-rn-home-search-open]');
      if (!trigger) return;
      event.preventDefault();
      openSearch();
    },
    { signal },
  );

  document.addEventListener(
    'keydown',
    (event) => {
      const target = event.target;
      const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target?.isContentEditable;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openSearch();
      } else if (event.key === '/' && !typing) {
        event.preventDefault();
        openSearch();
      }
    },
    { signal },
  );

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function renderSearchResults(items = []) {
    if (!resultsElement) return;
    if (!items.length) {
      resultsElement.innerHTML = `
        <div class="rn-home-search-empty">
          <i class="icon-base ti tabler-search-off"></i>
          <p>No matching documentation was found.</p>
        </div>`;
      return;
    }

    const groups = new Map();
    for (const item of items) {
      const group = item.group || item.section || 'Documentation';
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(item);
    }

    resultsElement.innerHTML = [...groups.entries()].map(([group, entries]) => `
      <section>
        <div class="rn-home-search-group-title">${escapeHtml(group)}</div>
        ${entries.map((item) => `
          <a class="rn-home-search-result" href="${escapeHtml(item.url || item.href || '#')}">
            <span class="rn-home-search-result-icon">
              <i class="icon-base ti ${escapeHtml(item.icon || 'tabler-file-text')}"></i>
            </span>
            <span class="rn-home-search-result-copy">
              <strong>${escapeHtml(item.title || item.label || 'Documentation')}</strong>
              <span>${escapeHtml(item.subtitle || item.description || '')}</span>
            </span>
            <i class="icon-base ti tabler-arrow-right"></i>
          </a>`).join('')}
      </section>`).join('');
  }

  async function searchDocs(query) {
    const q = String(query || '').trim();
    if (!resultsElement) return;
    if (q.length < 2) {
      resultsElement.innerHTML = `
        <div class="rn-home-search-empty">
          <i class="icon-base ti tabler-command"></i>
          <p>Type at least two characters to search the RawNode documentation.</p>
        </div>`;
      return;
    }

    searchController?.abort();
    searchController = new AbortController();

    resultsElement.innerHTML = `
      <div class="rn-home-search-empty">
        <span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
        <p>Searching RawNode…</p>
      </div>`;

    try {
      const endpoint = new URL(body.dataset.searchUrl || '/docs/search', window.location.origin);
      endpoint.searchParams.set('q', q);
      endpoint.searchParams.set('limit', '24');

      const response = await fetch(endpoint, {
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        signal: searchController.signal,
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || `Search failed with ${response.status}.`);
      renderSearchResults(payload.data || payload.results || []);
    } catch (error) {
      if (error.name === 'AbortError') return;
      resultsElement.innerHTML = `
        <div class="rn-home-search-empty">
          <i class="icon-base ti tabler-alert-circle"></i>
          <p>${escapeHtml(error.message || 'Could not search documentation.')}</p>
        </div>`;
    }
  }

  searchInput?.addEventListener(
    'input',
    () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => searchDocs(searchInput.value), 180);
    },
    { signal },
  );

  modalElement?.addEventListener(
    'hidden.bs.modal',
    () => {
      searchController?.abort();
      if (searchInput) searchInput.value = '';
      if (resultsElement) {
        resultsElement.innerHTML = `
          <div class="rn-home-search-empty">
            <i class="icon-base ti tabler-command"></i>
            <p>Start typing to search the RawNode documentation.</p>
          </div>`;
      }
    },
    { signal },
  );

  $$('[data-rn-current-year]').forEach((element) => {
    element.textContent = String(new Date().getFullYear());
  });

  const revealElements = $$('.rn-home-module-card, .rn-home-principle-grid article, .rn-home-protocol-shell, .rn-home-cta-shell');
  revealElements.forEach((element) => element.setAttribute('data-rn-reveal', ''));

  if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -10% 0px', threshold: .08 },
    );
    revealElements.forEach((element) => observer.observe(element));
    window.addEventListener('pagehide', () => observer.disconnect(), { once: true });
  } else {
    revealElements.forEach((element) => element.classList.add('is-visible'));
  }

  window.__rawnodeHome = {
    version: 1,
    openSearch,
    applyTheme,
    activateCodeTab,
    destroy() {
      abort.abort();
      searchController?.abort();
    },
  };
})();
