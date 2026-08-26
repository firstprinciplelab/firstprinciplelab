/**
 * pages-faq - RawNode FAQ page
 */
'use strict';

(function () {
  const page = document.getElementById('faq-page');
  if (!page) return;

  const dataUrl = page.dataset.faqsUrl || '/admin/faqs';
  const navEl = document.getElementById('faq-category-nav');
  const contentEl = document.getElementById('faq-category-content');
  const searchEl = document.getElementById('faq-search-input');
  const emptyEl = document.getElementById('faq-empty-state');
  const countEl = document.getElementById('faq-result-count');
  const sourceEl = document.getElementById('faq-source-badge');

  let state = {
    groups: [],
    query: '',
    source: 'loading',
  };

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function safeKey(value) {
    return String(value || 'general').replace(/[^a-z0-9_-]+/gi, '-');
  }

  function iconClass(icon) {
    const name = String(icon || 'tabler-help-circle').trim();
    return name.startsWith('tabler-') ? name : `tabler-${name}`;
  }

  function answerHtml(answer) {
    return escapeHtml(answer).replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>');
  }

  function itemMatches(item, group, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return true;

    const haystack = [
      group.label,
      group.description,
      item.question,
      item.answer,
      ...(item.tags || []),
    ].join(' ').toLowerCase();

    return haystack.includes(q);
  }

  function filteredGroups() {
    const q = state.query;
    return state.groups
      .map((group) => ({
        ...group,
        items: (group.items || []).filter((item) => itemMatches(item, group, q)),
      }))
      .filter((group) => group.items.length > 0);
  }

  function renderNav(groups) {
    if (!navEl) return;

    navEl.innerHTML = groups.map((group, index) => {
      const key = safeKey(group.key);
      const active = index === 0 ? 'active' : '';
      const selected = index === 0 ? 'true' : 'false';

      return `<li class="nav-item">
        <button class="nav-link ${active}" data-bs-toggle="tab" data-bs-target="#faq-tab-${key}" aria-selected="${selected}" type="button">
          <i class="icon-base ti ${escapeHtml(iconClass(group.icon))} icon-sm faq-nav-icon me-1_5"></i>
          <span class="align-middle">${escapeHtml(group.label)}</span>
          <span class="badge rounded-pill bg-label-secondary ms-auto">${group.items.length}</span>
        </button>
      </li>`;
    }).join('');
  }

  function renderContent(groups) {
    if (!contentEl) return;

    contentEl.innerHTML = groups.map((group, groupIndex) => {
      const key = safeKey(group.key);
      const active = groupIndex === 0 ? 'show active' : '';
      const accordionId = `faq-accordion-${key}`;
      const items = group.items.map((item, itemIndex) => {
        const itemId = `${accordionId}-${itemIndex + 1}`;
        const open = itemIndex === 0 ? 'show' : '';
        const buttonClass = itemIndex === 0 ? '' : 'collapsed';
        const expanded = itemIndex === 0 ? 'true' : 'false';

        return `<div class="card accordion-item ${itemIndex === 0 ? 'active' : ''}" data-faq-item>
          <h2 class="accordion-header">
            <button class="accordion-button ${buttonClass}" type="button" data-bs-toggle="collapse" aria-expanded="${expanded}" data-bs-target="#${itemId}" aria-controls="${itemId}">
              ${escapeHtml(item.question)}
            </button>
          </h2>
          <div id="${itemId}" class="accordion-collapse collapse ${open}" data-bs-parent="#${accordionId}">
            <div class="accordion-body">
              ${answerHtml(item.answer)}
              ${(item.tags || []).length ? `<div class="mt-3 d-flex flex-wrap gap-2">${item.tags.map((tag) => `<span class="badge bg-label-secondary">${escapeHtml(tag)}</span>`).join('')}</div>` : ''}
            </div>
          </div>
        </div>`;
      }).join('');

      return `<div class="tab-pane fade ${active}" id="faq-tab-${key}" role="tabpanel">
        <div class="d-flex mb-4 gap-4 align-items-center">
          <div>
            <span class="badge bg-label-primary rounded h-px-50 py-2">
              <i class="icon-base ti ${escapeHtml(iconClass(group.icon))} icon-30px"></i>
            </span>
          </div>
          <div>
            <h5 class="mb-0"><span class="align-middle">${escapeHtml(group.label)}</span></h5>
            <span>${escapeHtml(group.description || 'Helpful answers')}</span>
          </div>
        </div>
        <div id="${accordionId}" class="accordion">${items}</div>
      </div>`;
    }).join('');
  }

  function renderMeta(groups) {
    const total = groups.reduce((sum, group) => sum + group.items.length, 0);

    if (countEl) {
      countEl.textContent = state.query
        ? `${total} result${total === 1 ? '' : 's'} for “${state.query}”`
        : `${total} answer${total === 1 ? '' : 's'} available`;
    }

    if (sourceEl) {
      sourceEl.textContent = state.source === 'database' ? 'Live FAQ' : 'Default FAQ';
      sourceEl.className = state.source === 'database' ? 'badge bg-label-success' : 'badge bg-label-secondary';
    }
  }

  function render() {
    const groups = filteredGroups();
    renderMeta(groups);

    if (!groups.length) {
      if (navEl) navEl.innerHTML = '';
      if (contentEl) contentEl.innerHTML = '';
      if (emptyEl) emptyEl.classList.remove('d-none');
      return;
    }

    if (emptyEl) emptyEl.classList.add('d-none');
    renderNav(groups);
    renderContent(groups);
  }

  async function loadFaqs() {
    try {
      if (contentEl) {
        contentEl.innerHTML = '<div class="card"><div class="card-body text-center py-6">Loading FAQs...</div></div>';
      }

      const response = await fetch(dataUrl, {
        headers: {
          Accept: 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'same-origin',
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok === false) throw new Error(result.message || 'Could not load FAQs.');

      state.groups = Array.isArray(result.groups) ? result.groups : [];
      state.source = result.source || 'database';
      render();
    } catch (err) {
      console.error('[RawNode FAQ] load failed:', err);
      if (contentEl) {
        contentEl.innerHTML = `<div class="alert alert-danger" role="alert">${escapeHtml(err.message || 'Could not load FAQs.')}</div>`;
      }
    }
  }

  let searchTimer = null;
  searchEl?.addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.query = searchEl.value.trim();
      render();
    }, 120);
  });

  loadFaqs();
})();