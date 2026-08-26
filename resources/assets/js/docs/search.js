'use strict';

import { navigate } from './navigation.js';

export function mountSearch(context = {}) {
  const state = context.state;
  const diagnostics = context.diagnostics;
  const dialog = ensureDialog();
  const controller = new AbortController();
  const signal = controller.signal;
  let requestController = null;
  let timer = null;

  const open = () => {
    if (!dialog.open) dialog.showModal?.();
    state?.searchOpen?.(true);
    queueMicrotask(() => dialog.querySelector('input')?.focus());
  };
  const close = () => {
    dialog.close?.();
    state?.searchOpen?.(false);
    requestController?.abort();
  };

  document.querySelector('[data-rn-docs-search-open]')?.addEventListener('click', open, { signal });
  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); open(); }
    if (event.key === 'Escape' && dialog.open) close();
  }, { signal });
  dialog.querySelector('[data-rn-docs-search-close]')?.addEventListener('click', close, { signal });
  dialog.addEventListener('close', () => state?.searchOpen?.(false), { signal });

  const input = dialog.querySelector('input');
  input?.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => void runSearch(input.value), 120);
  }, { signal });

  dialog.addEventListener('click', (event) => {
    const link = event.target?.closest?.('a[href]');
    if (!link) return;
    event.preventDefault();
    close();
    navigate(link.href);
  }, { signal });

  async function runSearch(query) {
    const results = dialog.querySelector('[data-rn-docs-command-results]');
    const value = String(query || '').trim().slice(0, 120);
    if (!value) { results.innerHTML = '<p class="p-4 mb-0 text-body-secondary">Type to search the documentation.</p>'; return; }
    requestController?.abort();
    requestController = new AbortController();
    results.innerHTML = '<p class="p-4 mb-0 text-body-secondary">Searching…</p>';
    const version = location.pathname.split('/').filter(Boolean)[1] || '1.x';
    try {
      const response = await fetch(`/docs/${encodeURIComponent(version)}/search?q=${encodeURIComponent(value)}&limit=12`, { credentials: 'same-origin', headers: { Accept: 'application/json' }, signal: requestController.signal });
      const payload = await response.json();
      if (!response.ok || payload.ok !== true) throw new Error(payload?.error?.message || 'Search failed.');
      results.innerHTML = payload.results.length
        ? payload.results.map((entry) => `<a class="list-group-item list-group-item-action" href="${escapeAttr(entry.href)}"><strong>${escapeHtml(entry.title)}</strong><div class="small text-body-secondary">${escapeHtml(entry.description)}</div></a>`).join('')
        : '<p class="p-4 mb-0 text-body-secondary">No results.</p>';
      diagnostics?.record('search:completed', { count: payload.results.length });
    } catch (error) {
      if (error?.name === 'AbortError') return;
      results.innerHTML = '<p class="p-4 mb-0 text-danger">Search is temporarily unavailable.</p>';
      diagnostics?.record('search:failed', { message: error?.message || String(error) });
    }
  }

  return () => {
    clearTimeout(timer);
    requestController?.abort();
    controller.abort();
    if (dialog.open) dialog.close?.();
  };
}

function ensureDialog() {
  let dialog = document.querySelector('[data-rn-docs-search-dialog]');
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.className = 'rn-docs-search-dialog';
  dialog.dataset.rnDocsSearchDialog = '';
  dialog.dataset.rnOwner = 'client';
  dialog.dataset.rnPermanent = '';
  dialog.innerHTML = '<div class="card border-0"><div class="card-header d-flex gap-2"><input class="form-control" type="search" placeholder="Search RawNode documentation" aria-label="Search RawNode documentation"><button class="btn btn-icon btn-text-secondary" type="button" data-rn-docs-search-close aria-label="Close search">×</button></div><div class="list-group list-group-flush rn-docs-search-results" data-rn-docs-command-results><p class="p-4 mb-0 text-body-secondary">Type to search the documentation.</p></div></div>';
  document.body.appendChild(dialog);
  return dialog;
}

function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
function escapeAttr(value) { return escapeHtml(value).replace(/`/g, '&#96;'); }

export default mountSearch;
