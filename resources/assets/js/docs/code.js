'use strict';

export function mountCodeTools(root = document, options = {}) {
  const controller = new AbortController();
  const signal = controller.signal;
  const created = [];

  for (const pre of root.querySelectorAll?.('pre') || []) {
    if (pre.dataset.rnDocsCodeMounted === 'true') continue;
    pre.dataset.rnDocsCodeMounted = 'true';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-sm btn-label-secondary rn-docs-copy';
    button.textContent = 'Copy';
    button.setAttribute('aria-label', 'Copy code');
    button.addEventListener('click', async () => {
      const text = pre.querySelector('code')?.textContent || pre.textContent || '';
      try {
        await navigator.clipboard.writeText(text);
        button.textContent = 'Copied';
        setTimeout(() => { if (button.isConnected) button.textContent = 'Copy'; }, 1200);
      } catch {
        button.textContent = 'Copy failed';
      }
    }, { signal });
    pre.appendChild(button);
    created.push(button);
  }

  root.addEventListener?.('click', (event) => {
    const tab = event.target?.closest?.('[data-rn-code-tab]');
    if (!tab) return;
    const group = tab.closest('[data-rn-code-tabs]');
    if (!group) return;
    const name = tab.getAttribute('data-rn-code-tab');
    for (const candidate of group.querySelectorAll('[data-rn-code-tab]')) candidate.setAttribute('aria-selected', candidate === tab ? 'true' : 'false');
    for (const panel of group.querySelectorAll('[data-rn-code-panel]')) panel.hidden = panel.getAttribute('data-rn-code-panel') !== name;
  }, { signal });

  return () => {
    controller.abort();
    for (const button of created) try { button.remove(); } catch {}
    for (const pre of root.querySelectorAll?.('pre[data-rn-docs-code-mounted]') || []) delete pre.dataset.rnDocsCodeMounted;
  };
}

export default mountCodeTools;
