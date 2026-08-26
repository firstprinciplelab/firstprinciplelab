const calloutDefinition = {
  create(block) {
    const outer = document.createElement('article');
    outer.className = 'rn-editor-block article-callout-editor';
    outer.dataset.blockId = block.id;
    outer.dataset.type = 'article.callout';

    const body = document.createElement('div');
    body.className = 'rn-editor-block-body';

    const title = document.createElement('input');
    title.type = 'text';
    title.className = 'article-callout-editor__title';
    title.dataset.rnEdit = 'callout-title';
    title.placeholder = 'Callout title';

    const content = document.createElement('div');
    content.className = 'article-callout-editor__content';
    content.dataset.rnEdit = 'text';
    content.contentEditable = 'true';
    content.setAttribute('role', 'textbox');
    content.setAttribute('aria-multiline', 'true');

    body.append(title, content);
    outer.append(body);
    return outer;
  },

  update(element, block, context = {}) {
    const title = element.querySelector('[data-rn-edit="callout-title"]');
    const content = element.querySelector('[data-rn-edit="text"]');
    const text = (block.children || []).map((leaf) => leaf?.text || '').join('');

    element.dataset.tone = block.tone || 'info';
    element.className = `rn-editor-block article-callout-editor article-callout-editor--${block.tone || 'info'}`;
    if (title && title !== element.getRootNode().activeElement) title.value = block.title || '';
    if (content && content.textContent !== text && !context.composing) content.textContent = text;
    if (content) content.contentEditable = context.readonly ? 'false' : 'true';
    if (title) title.readOnly = context.readonly === true;
    return element;
  },
};

window.RawNodeEditor = {
  ...(window.RawNodeEditor || {}),
  blocks: {
    ...(window.RawNodeEditor?.blocks || {}),
    'article.callout': calloutDefinition,
  },
};

await import('#editor/client');

const editor = document.querySelector('#article-editor');
const status = document.querySelector('#article-save-status');

function setStatus(message) {
  if (status) status.textContent = message;
}

editor?.addEventListener('raw-editor:loaded', () => setStatus('Ready'));
editor?.addEventListener('raw-editor:change', (event) => {
  setStatus(`Saving ${Number(event.detail?.pending || 1)} change(s)…`);
});
editor?.addEventListener('raw-editor:saved', () => setStatus('Saved'));
editor?.addEventListener('raw-editor:realtime-status', (event) => {
  const state = event.detail?.status || event.detail?.state || event.detail;
  if (state === 'offline' || state === 'disconnected') {
    setStatus(`Offline — ${editor.getPendingOperations().length} pending`);
  }
});
editor?.addEventListener('raw-editor:conflict', (event) => {
  setStatus(event.detail?.automatic
    ? 'Remote changes merged; saving again…'
    : 'A newer revision exists. Review before retrying.');
});
editor?.addEventListener('raw-editor:operation-error', (event) => {
  const error = event.detail?.error;
  setStatus(error?.code === 'EDITOR_VERSION_CONFLICT'
    ? 'A newer revision exists. Reload or rebase before saving.'
    : `Save failed${error?.code ? ` (${error.code})` : ''}`);
});
editor?.addEventListener('raw-editor:error', (event) => {
  const error = event.detail?.error;
  setStatus(`Editor error${error?.code ? ` (${error.code})` : ''}`);
});

window.addEventListener('pagehide', () => editor?.queue?.persistNow?.(), { once: true });
