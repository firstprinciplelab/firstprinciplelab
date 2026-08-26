'use strict';

function normalize(value) {
  return String(value || '').trim().toLowerCase();
}

export function createViewDocsSearch(document, { scope = null, endpoint } = {}) {
  const modal = document.getElementById('docsSearchModal');
  const input = document.getElementById('docs-search-input');
  const results = document.getElementById('docs-search-results');
  let records = null;
  let controller = null;

  const load = async () => {
    if (records) return records;
    controller = new AbortController();
    const response = await fetch(endpoint, { credentials: 'same-origin', signal: controller.signal, headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`View documentation search failed with HTTP ${response.status}.`);
    const payload = await response.json();
    records = Array.isArray(payload?.records) ? payload.records : [];
    return records;
  };

  const render = async () => {
    if (!input || !results) return;
    const query = normalize(input.value);
    if (!query) { results.replaceChildren(); return; }
    const values = (await load()).map((record) => {
      const haystack = normalize([record.title, record.description, ...(record.keywords || []), ...(record.aliases || [])].join(' '));
      const score = haystack.startsWith(query) ? 3 : record.title?.toLowerCase().includes(query) ? 2 : haystack.includes(query) ? 1 : 0;
      return { record, score };
    }).filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score || a.record.title.localeCompare(b.record.title)).slice(0, 12);
    const fragment = document.createDocumentFragment();
    for (const { record } of values) {
      const link = document.createElement('a');
      link.className = 'rn-view-docs-search-result';
      link.href = record.url;
      const title = document.createElement('strong');
      title.textContent = record.title;
      const description = document.createElement('span');
      description.textContent = record.description || '';
      link.append(title, description);
      fragment.appendChild(link);
    }
    results.replaceChildren(fragment);
  };

  const open = async () => {
    try { await load(); } catch {}
    if (modal?.showModal) modal.showModal();
    else modal?.classList?.add('show');
    input?.focus?.();
  };

  const onInput = () => { void render().catch(() => {}); };
  if (scope?.listen && input) scope.listen(input, 'input', onInput);
  else input?.addEventListener?.('input', onInput);
  const dispose = () => {
    controller?.abort();
    if (!scope?.listen) input?.removeEventListener?.('input', onInput);
    results?.replaceChildren?.();
  };
  scope?.own?.(dispose, { label: 'view-docs-search' });
  return { open, dispose };
}
