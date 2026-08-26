'use strict';

(() => {
  const root = document.documentElement;
  const body = document.body;
  if (!body?.matches?.('[data-rn-home]')) return;

  window.__rawnodeHome?.destroy?.();

  const abort = new AbortController();
  const { signal } = abort;
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];

  const THEME_KEY = 'rawnode-docs-theme';
  const SYSTEM_QUERY = window.matchMedia?.('(prefers-color-scheme: dark)');
  const REDUCED_MOTION_QUERY = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const themeIcons = {
    light: 'sun',
    dark: 'moon-stars',
    system: 'device-desktop-analytics',
  };
  const copyResetTimers = new Set();
  const copyState = new WeakMap();
  const codeDemoState = new WeakMap();
  let revealObserver = null;
  let searchTimer = null;
  let searchController = null;
  let searchFocusTimer = null;

  function storageGet(key, fallback = null) {
    try {
      const value = localStorage.getItem(key);
      return value == null ? fallback : value;
    } catch {
      return fallback;
    }
  }

  function storageSet(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  function selectedTheme() {
    return storageGet(THEME_KEY, 'dark');
  }

  function effectiveTheme(preference) {
    if (preference !== 'system') return preference;
    return SYSTEM_QUERY?.matches ? 'dark' : 'light';
  }

  function applyTheme(preference, persist = true) {
    const selected = ['light', 'dark', 'system'].includes(preference)
      ? preference
      : 'dark';
    const effective = effectiveTheme(selected);

    if (persist) storageSet(THEME_KEY, selected);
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

  function cssEscape(value) {
    const input = String(value || '');
    if (globalThis.CSS?.escape) return globalThis.CSS.escape(input);
    return input.replace(/[\"']/g, (character) => `\\${character}`);
  }

  function slug(value, fallback = 'tab') {
    const normalized = String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return normalized || fallback;
  }

  function uniqueId(base) {
    const initial = slug(base, 'rn-tab');
    if (!document.getElementById(initial)) return initial;
    let index = 2;
    while (document.getElementById(`${initial}-${index}`)) index += 1;
    return `${initial}-${index}`;
  }

  function resolveCodeDemo(scopeOrNode = null, name = null) {
    if (scopeOrNode instanceof Element) {
      if (scopeOrNode.matches('[data-rn-code-demo]')) return scopeOrNode;
      return scopeOrNode.closest('[data-rn-code-demo]')
        || scopeOrNode.closest('.rn-home-code-card')
        || null;
    }

    if (typeof scopeOrNode === 'string') {
      return $(scopeOrNode);
    }

    if (name) {
      const matchingTab = $(`[data-code-tab="${cssEscape(name)}"]`);
      return matchingTab?.closest('[data-rn-code-demo]')
        || matchingTab?.closest('.rn-home-code-card')
        || null;
    }

    return $('[data-rn-code-demo]') || $('.rn-home-code-card');
  }

  function codeDemoParts(demo) {
    if (!demo) return { categories: [], tabs: [], panels: [] };
    return {
      categories: $$('[data-code-category]', demo),
      tabs: $$('[data-code-tab]', demo),
      panels: $$('[data-code-panel]', demo),
    };
  }

  function applyCodeCategory(demo, name) {
    const { categories, tabs, panels } = codeDemoParts(demo);
    const selected = categories.find(
      (button) => button.dataset.codeCategory === name && !button.disabled,
    ) || categories.find((button) => !button.disabled) || null;

    if (!selected) return null;
    const selectedName = selected.dataset.codeCategory;

    categories.forEach((button) => {
      const active = button === selected;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    tabs.forEach((tab) => {
      const visible = !tab.dataset.codeGroup
        || tab.dataset.codeGroup === selectedName;
      tab.hidden = !visible;
      tab.setAttribute('aria-hidden', String(!visible));

      if (!visible) {
        tab.classList.remove('active');
        tab.setAttribute('aria-selected', 'false');
        tab.tabIndex = -1;
      }
    });

    panels.forEach((panel) => {
      const visible = !panel.dataset.codeGroup
        || panel.dataset.codeGroup === selectedName;
      if (!visible) {
        panel.classList.remove('active');
        panel.hidden = true;
        panel.setAttribute('aria-hidden', 'true');
      }
    });

    const state = codeDemoState.get(demo) || { tabs: Object.create(null) };
    state.category = selectedName;
    codeDemoState.set(demo, state);
    return selectedName;
  }

  function activateCodeCategory(
    name,
    scopeOrNode = null,
    focus = false,
    preferredTab = null,
  ) {
    const demo = resolveCodeDemo(scopeOrNode);
    if (!demo) return false;

    const selectedCategory = applyCodeCategory(demo, name);
    if (!selectedCategory) return false;

    const { categories, tabs } = codeDemoParts(demo);
    const state = codeDemoState.get(demo) || { tabs: Object.create(null) };
    const remembered = preferredTab || state.tabs?.[selectedCategory];
    const visibleTabs = tabs.filter(
      (tab) => !tab.hidden && !tab.disabled
        && tab.getAttribute('aria-disabled') !== 'true',
    );
    const selectedTab = visibleTabs.find(
      (tab) => tab.dataset.codeTab === remembered,
    ) || visibleTabs.find((tab) => tab.hasAttribute('data-code-default'))
      || visibleTabs[0]
      || null;

    if (selectedTab) {
      activateCodeTab(selectedTab.dataset.codeTab, demo, false);
    }

    if (focus) {
      const button = categories.find(
        (item) => item.dataset.codeCategory === selectedCategory,
      );
      button?.focus({ preventScroll: true });
    }

    return true;
  }

  function scrollTabIntoView(tab) {
    const tablist = tab?.closest('[role="tablist"]');
    if (!tablist) return;

    const left = tab.offsetLeft;
    const right = left + tab.offsetWidth;
    const visibleLeft = tablist.scrollLeft;
    const visibleRight = visibleLeft + tablist.clientWidth;
    const padding = 12;
    let target = null;

    if (left < visibleLeft + padding) target = Math.max(0, left - padding);
    else if (right > visibleRight - padding) {
      target = Math.max(0, right - tablist.clientWidth + padding);
    }

    if (target == null) return;
    tablist.scrollTo({
      left: target,
      behavior: REDUCED_MOTION_QUERY?.matches ? 'auto' : 'smooth',
    });
  }

  function activateCodeTab(name, scopeOrNode = null, focus = false) {
    const demo = resolveCodeDemo(scopeOrNode, name);
    if (!demo) return false;

    const { tabs, panels } = codeDemoParts(demo);
    let selected = tabs.find(
      (tab) => tab.dataset.codeTab === name && !tab.disabled,
    ) || null;

    if (selected?.hidden && selected.dataset.codeGroup) {
      applyCodeCategory(demo, selected.dataset.codeGroup);
    }

    selected ||= tabs.find(
      (tab) => !tab.hidden && !tab.disabled
        && tab.getAttribute('aria-disabled') !== 'true',
    ) || null;
    if (!selected) return false;

    const selectedName = selected.dataset.codeTab;
    const selectedGroup = selected.dataset.codeGroup || null;

    tabs.forEach((tab) => {
      const active = tab === selected;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    });

    panels.forEach((panel) => {
      const active = panel.dataset.codePanel === selectedName;
      panel.classList.toggle('active', active);
      panel.hidden = !active;
      panel.setAttribute('aria-hidden', String(!active));
    });

    if (selectedGroup) {
      const state = codeDemoState.get(demo) || { tabs: Object.create(null) };
      state.tabs ||= Object.create(null);
      state.tabs[selectedGroup] = selectedName;
      state.category = selectedGroup;
      codeDemoState.set(demo, state);
    }

    scrollTabIntoView(selected);
    if (focus) selected.focus({ preventScroll: true });
    return true;
  }

  function initializeCodeDemo(demo, index) {
    if (!demo || demo.dataset.rnCodeDemoReady === 'true') return;

    const demoId = demo.id || uniqueId(`rn-code-demo-${index + 1}`);
    demo.id = demoId;
    const { categories, tabs, panels } = codeDemoParts(demo);
    const panelsByName = new Map(
      panels.map((panel) => [panel.dataset.codePanel, panel]),
    );

    categories.forEach((button) => {
      button.setAttribute(
        'aria-pressed',
        button.getAttribute('aria-pressed') || 'false',
      );
    });

    tabs.forEach((tab, tabIndex) => {
      const name = tab.dataset.codeTab || `tab-${tabIndex + 1}`;
      const panel = panelsByName.get(name);
      tab.dataset.codeTab = name;
      tab.id ||= uniqueId(`${demoId}-tab-${slug(name)}`);
      tab.setAttribute('role', 'tab');
      tab.setAttribute(
        'aria-selected',
        tab.getAttribute('aria-selected') || 'false',
      );
      tab.tabIndex = -1;

      if (panel) {
        panel.id ||= uniqueId(`${demoId}-panel-${slug(name)}`);
        panel.setAttribute('role', 'tabpanel');
        panel.setAttribute('aria-labelledby', tab.id);
        tab.setAttribute('aria-controls', panel.id);
      }
    });

    const tablist = tabs[0]?.closest('[role="tablist"], .rn-home-code-tabs');
    if (tablist) {
      tablist.setAttribute('role', 'tablist');
      tablist.setAttribute('aria-orientation', 'horizontal');
    }

    const initialTab = tabs.find(
      (tab) => tab.getAttribute('aria-selected') === 'true',
    ) || tabs.find((tab) => tab.classList.contains('active'))
      || tabs.find((tab) => !tab.disabled);
    const initialCategory = categories.find(
      (button) => button.getAttribute('aria-pressed') === 'true',
    )?.dataset.codeCategory
      || categories.find((button) => button.classList.contains('active'))
        ?.dataset.codeCategory
      || initialTab?.dataset.codeGroup
      || null;

    demo.dataset.rnCodeDemoReady = 'true';

    if (initialCategory) {
      activateCodeCategory(
        initialCategory,
        demo,
        false,
        initialTab?.dataset.codeTab || null,
      );
    } else if (initialTab) {
      activateCodeTab(initialTab.dataset.codeTab, demo, false);
    }
  }

  function initializeCodeDemos() {
    $$('.rn-home-code-card').forEach((card) => {
      if (!card.closest('[data-rn-code-demo]') && $('[data-code-tab]', card)) {
        card.setAttribute('data-rn-code-demo', '');
      }
    });

    $$('[data-rn-code-demo]').forEach(initializeCodeDemo);
  }

  function resolveIsomorphicDemo(scopeOrNode = null, name = null) {
    if (scopeOrNode instanceof Element) {
      return scopeOrNode.closest('[data-rn-isomorphic-demo]')
        || scopeOrNode.closest('.rn-home-isomorphism-shell')
        || null;
    }
    if (name) {
      const tab = $(`[data-iso-tab="${cssEscape(name)}"]`);
      return tab?.closest('[data-rn-isomorphic-demo]')
        || tab?.closest('.rn-home-isomorphism-shell')
        || null;
    }
    return $('[data-rn-isomorphic-demo]') || $('.rn-home-isomorphism-shell');
  }

  function activateIsomorphicTab(name, focus = false, scopeOrNode = null) {
    const demo = resolveIsomorphicDemo(scopeOrNode, name) || document;
    const tabs = $$('[data-iso-tab]', demo);
    const panels = $$('[data-iso-panel]', demo);
    const selected = tabs.find((tab) => tab.dataset.isoTab === name && !tab.disabled)
      || tabs.find((tab) => !tab.disabled)
      || null;
    if (!selected) return false;

    tabs.forEach((button) => {
      const active = button === selected;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    });

    panels.forEach((panel) => {
      const active = panel.dataset.isoPanel === selected.dataset.isoTab;
      panel.classList.toggle('active', active);
      panel.hidden = !active;
      panel.setAttribute('aria-hidden', String(!active));
    });

    scrollTabIntoView(selected);
    if (focus) selected.focus({ preventScroll: true });
    return true;
  }

  function moveTabFocus(current, direction) {
    const tablist = current.closest('[role="tablist"]');
    if (!tablist) return;

    const tabs = [...tablist.querySelectorAll('[role="tab"]')]
      .filter((tab) => !tab.hidden && !tab.disabled
        && tab.getAttribute('aria-disabled') !== 'true');
    const index = tabs.indexOf(current);
    if (index < 0 || tabs.length < 2) return;

    let nextIndex = index;
    if (direction === 'next') nextIndex = (index + 1) % tabs.length;
    if (direction === 'previous') nextIndex = (index - 1 + tabs.length) % tabs.length;
    if (direction === 'first') nextIndex = 0;
    if (direction === 'last') nextIndex = tabs.length - 1;

    const next = tabs[nextIndex];
    if (next.dataset.codeTab) {
      activateCodeTab(next.dataset.codeTab, next, true);
    } else if (next.dataset.isoTab) {
      activateIsomorphicTab(next.dataset.isoTab, true, next);
    }
  }

  initializeCodeDemos();
  activateIsomorphicTab('frontend');

  async function copyText(value) {
    const text = String(value || '');
    if (!text) return false;

    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }

    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.inset = '-1000px auto auto -1000px';
    body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand?.('copy') === true;
    textarea.remove();
    return copied;
  }

  function setCopyState(button, copied) {
    const previous = copyState.get(button);
    if (previous?.timer) {
      clearTimeout(previous.timer);
      copyResetTimers.delete(previous.timer);
    }

    const originalNodes = previous?.originalNodes
      || [...button.childNodes].map((node) => node.cloneNode(true));
    const icon = document.createElement('i');
    icon.className = copied
      ? 'icon-base ti tabler-check'
      : 'icon-base ti tabler-alert-circle';
    icon.setAttribute('aria-hidden', 'true');
    button.replaceChildren(icon, document.createTextNode(copied ? ' Copied' : ' Copy failed'));
    button.setAttribute('aria-live', 'polite');

    const timer = window.setTimeout(() => {
      button.replaceChildren(...originalNodes.map((node) => node.cloneNode(true)));
      button.removeAttribute('aria-live');
      copyResetTimers.delete(timer);
      copyState.delete(button);
    }, 1400);

    copyState.set(button, { originalNodes, timer });
    copyResetTimers.add(timer);
  }

  document.addEventListener(
    'click',
    (event) => {
      const category = event.target.closest('[data-code-category]');
      if (category) {
        event.preventDefault();
        activateCodeCategory(
          category.dataset.codeCategory,
          category,
          false,
        );
        return;
      }

      const tab = event.target.closest('[data-code-tab]');
      if (tab) {
        event.preventDefault();
        activateCodeTab(tab.dataset.codeTab, tab, false);
        return;
      }

      const isoTab = event.target.closest('[data-iso-tab]');
      if (isoTab) {
        event.preventDefault();
        activateIsomorphicTab(isoTab.dataset.isoTab, false, isoTab);
        return;
      }

      const copy = event.target.closest('[data-copy-code]');
      if (!copy) return;

      event.preventDefault();
      const panel = copy.closest('[data-code-panel], [data-iso-panel]');
      const code = panel?.querySelector('code')?.innerText || '';
      if (!code) return;

      copyText(code)
        .then((copied) => setCopyState(copy, copied))
        .catch(() => setCopyState(copy, false));
    },
    { signal },
  );

  document.addEventListener(
    'keydown',
    (event) => {
      const category = event.target.closest?.('[data-code-category]');
      if (category) {
        const direction = {
          ArrowRight: 1,
          ArrowDown: 1,
          ArrowLeft: -1,
          ArrowUp: -1,
          Home: 'first',
          End: 'last',
        }[event.key];

        if (direction !== undefined) {
          event.preventDefault();
          const demo = resolveCodeDemo(category);
          const buttons = $$('[data-code-category]', demo)
            .filter((button) => !button.disabled);
          const current = buttons.indexOf(category);
          let nextIndex = current;
          if (direction === 'first') nextIndex = 0;
          else if (direction === 'last') nextIndex = buttons.length - 1;
          else nextIndex = (current + direction + buttons.length) % buttons.length;
          const next = buttons[nextIndex];
          activateCodeCategory(next.dataset.codeCategory, next, true);
        }
        return;
      }

      const tab = event.target.closest?.('[data-code-tab], [data-iso-tab]');
      if (!tab) return;

      const direction = {
        ArrowRight: 'next',
        ArrowDown: 'next',
        ArrowLeft: 'previous',
        ArrowUp: 'previous',
        Home: 'first',
        End: 'last',
      }[event.key];

      if (!direction) return;
      event.preventDefault();
      moveTabFocus(tab, direction);
    },
    { signal },
  );

  const modalElement = $('#rnHomeSearchModal');
  const searchInput = $('#rnHomeSearchInput');
  const resultsElement = $('#rnHomeSearchResults');
  const searchModal = modalElement && window.bootstrap?.Modal
    ? window.bootstrap.Modal.getOrCreateInstance(modalElement)
    : null;

  function openSearch() {
    searchModal?.show();
    clearTimeout(searchFocusTimer);
    searchFocusTimer = window.setTimeout(() => searchInput?.focus(), 120);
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
      const typing = target instanceof HTMLInputElement
        || target instanceof HTMLTextAreaElement
        || target?.isContentEditable;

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

  function searchEmpty(iconName, message, options = {}) {
    const wrapper = document.createElement('div');
    wrapper.className = 'rn-home-search-empty';

    if (options.loading) {
      const spinner = document.createElement('span');
      spinner.className = 'spinner-border spinner-border-sm';
      spinner.setAttribute('role', 'status');
      spinner.setAttribute('aria-hidden', 'true');
      wrapper.appendChild(spinner);
    } else {
      const icon = document.createElement('i');
      icon.className = `icon-base ti ${iconName}`;
      icon.setAttribute('aria-hidden', 'true');
      wrapper.appendChild(icon);
    }

    const paragraph = document.createElement('p');
    paragraph.textContent = message;
    wrapper.appendChild(paragraph);
    return wrapper;
  }

  function safeResultUrl(value) {
    const fallback = body.dataset.docsUrl || '/docs/1.x';
    try {
      const url = new URL(value || fallback, window.location.origin);
      if (!['http:', 'https:'].includes(url.protocol)) return fallback;
      if (url.origin !== window.location.origin) return fallback;
      return `${url.pathname}${url.search}${url.hash}`;
    } catch {
      return fallback;
    }
  }

  function renderSearchResults(items = []) {
    if (!resultsElement) return;
    if (!items.length) {
      resultsElement.replaceChildren(
        searchEmpty('tabler-search-off', 'No matching documentation was found.'),
      );
      return;
    }

    const groups = new Map();
    for (const item of items) {
      const group = String(item.group || item.section || 'Documentation');
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(item);
    }

    const fragment = document.createDocumentFragment();
    for (const [group, entries] of groups) {
      const section = document.createElement('section');
      const title = document.createElement('div');
      title.className = 'rn-home-search-group-title';
      title.textContent = group;
      section.appendChild(title);

      for (const item of entries) {
        const link = document.createElement('a');
        link.className = 'rn-home-search-result';
        link.href = safeResultUrl(item.url || item.href);

        const iconWrap = document.createElement('span');
        iconWrap.className = 'rn-home-search-result-icon';
        const icon = document.createElement('i');
        const iconName = /^tabler-[a-z0-9-]+$/i.test(String(item.icon || ''))
          ? item.icon
          : 'tabler-file-text';
        icon.className = `icon-base ti ${iconName}`;
        icon.setAttribute('aria-hidden', 'true');
        iconWrap.appendChild(icon);

        const copy = document.createElement('span');
        copy.className = 'rn-home-search-result-copy';
        const strong = document.createElement('strong');
        strong.textContent = String(item.title || item.label || 'Documentation');
        const subtitle = document.createElement('span');
        subtitle.textContent = String(item.subtitle || item.description || '');
        copy.append(strong, subtitle);

        const arrow = document.createElement('i');
        arrow.className = 'icon-base ti tabler-arrow-right';
        arrow.setAttribute('aria-hidden', 'true');

        link.append(iconWrap, copy, arrow);
        section.appendChild(link);
      }

      fragment.appendChild(section);
    }

    resultsElement.replaceChildren(fragment);
  }

  async function searchDocs(query) {
    const q = String(query || '').trim();
    if (!resultsElement) return;

    if (q.length < 2) {
      resultsElement.replaceChildren(
        searchEmpty(
          'tabler-command',
          'Type at least two characters to search the RawNode documentation.',
        ),
      );
      return;
    }

    searchController?.abort();
    searchController = new AbortController();
    resultsElement.replaceChildren(
      searchEmpty('', 'Searching RawNode…', { loading: true }),
    );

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
      if (!response.ok) {
        throw new Error(payload.message || `Search failed with ${response.status}.`);
      }
      renderSearchResults(payload.data || payload.results || []);
    } catch (error) {
      if (error.name === 'AbortError') return;
      resultsElement.replaceChildren(
        searchEmpty(
          'tabler-alert-circle',
          error.message || 'Could not search documentation.',
        ),
      );
    }
  }

  searchInput?.addEventListener(
    'input',
    () => {
      clearTimeout(searchTimer);
      searchTimer = window.setTimeout(() => searchDocs(searchInput.value), 180);
    },
    { signal },
  );

  modalElement?.addEventListener(
    'hidden.bs.modal',
    () => {
      searchController?.abort();
      clearTimeout(searchTimer);
      clearTimeout(searchFocusTimer);
      if (searchInput) searchInput.value = '';
      resultsElement?.replaceChildren(
        searchEmpty(
          'tabler-command',
          'Start typing to search the RawNode documentation.',
        ),
      );
    },
    { signal },
  );

  $$('[data-rn-current-year]').forEach((element) => {
    element.textContent = String(new Date().getFullYear());
  });

  const revealElements = $$([
    '.rn-home-module-card',
    '.rn-home-dual-card',
    '.rn-home-canonical-statement',
    '.rn-home-isomorphism-shell',
    '.rn-home-principle-grid article',
    '.rn-home-protocol-shell',
    '.rn-home-cta-shell',
    '.rn-home-featured-card',
    '.rn-home-primary-card',
    '.rn-home-capability-card',
    '.rn-home-code-demo-shell',
    '.rn-home-unified-shell',
    '.rn-home-unified-topology',
  ].join(', '));

  revealElements.forEach((element) => element.setAttribute('data-rn-reveal', ''));

  if ('IntersectionObserver' in window && !REDUCED_MOTION_QUERY?.matches) {
    revealObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-visible');
          revealObserver?.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0.08 },
    );
    revealElements.forEach((element) => revealObserver.observe(element));
  } else {
    revealElements.forEach((element) => element.classList.add('is-visible'));
  }

  window.addEventListener(
    'pagehide',
    () => window.__rawnodeHome?.destroy?.(),
    { once: true, signal },
  );

  window.__rawnodeHome = {
    version: 3,
    openSearch,
    applyTheme,
    activateCodeTab,
    activateIsomorphicTab,
    initializeCodeDemos,
    destroy() {
      abort.abort();
      searchController?.abort();
      revealObserver?.disconnect();
      clearTimeout(searchTimer);
      clearTimeout(searchFocusTimer);
      for (const timer of copyResetTimers) clearTimeout(timer);
      copyResetTimers.clear();
    },
  };
})();
