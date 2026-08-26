'use strict';

export function enhanceCodeBlocks(root, { scope = null } = {}) {
  const disposers = [];
  for (const pre of root?.querySelectorAll?.('pre') || []) {
    if (pre.dataset.rnViewDocsEnhanced === 'true') continue;
    pre.dataset.rnViewDocsEnhanced = 'true';
    const code = pre.querySelector('code');
    if (!code) continue;
    const button = pre.ownerDocument.createElement('button');
    button.type = 'button';
    button.className = 'rn-view-docs-copy';
    button.textContent = 'Copy';
    button.setAttribute('aria-label', 'Copy code example');
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(code.textContent || '');
        button.textContent = 'Copied';
      } catch {
        button.textContent = 'Copy failed';
      }
      setTimeout(() => { button.textContent = 'Copy'; }, 1_500);
    };
    if (scope?.listen) scope.listen(button, 'click', copy);
    else {
      button.addEventListener('click', copy);
      disposers.push(() => button.removeEventListener('click', copy));
    }
    pre.appendChild(button);
    disposers.push(() => button.remove());
  }
  return { dispose() { for (const fn of disposers.reverse()) { try { fn(); } catch {} } } };
}
