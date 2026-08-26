'use strict';

function slugify(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]+/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || `section-${Math.random().toString(36).slice(2)}`;
}

function ensureHeadingIds(root) {
  const seen = new Set();
  for (const heading of root.querySelectorAll('h2, h3, h4')) {
    let id = heading.id || slugify(heading.textContent);
    const base = id;
    let index = 2;
    while (seen.has(id) || document.getElementById(id) && document.getElementById(id) !== heading) id = `${base}-${index++}`;
    heading.id = id;
    seen.add(id);
  }
}

function buildToc(root) {
  const target = document.querySelector('[data-docs-toc-list]');
  if (!target) return;
  const headings = Array.from(root.querySelectorAll('h2, h3, h4'));
  target.innerHTML = headings.length
    ? headings.map((heading) => {
        const level = heading.tagName.slice(1);
        return `<a href="#${heading.id}" data-level="${level}">${escapeHtml(heading.textContent || '')}</a>`;
      }).join('')
    : '<span class="text-body-secondary small">No sections</span>';
}

function enhanceCodeBlocks(root) {
  const cleanups = [];
  for (const pre of root.querySelectorAll('pre')) {
    if (pre.querySelector('[data-docs-copy-code]')) continue;
    const code = pre.querySelector('code');
    if (!code) continue;
    pre.style.position ||= 'relative';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-sm btn-label-primary rn-docs-copy-button';
    button.dataset.docsCopyCode = '1';
    button.textContent = 'Copy';
    const onClick = async () => {
      try {
        await navigator.clipboard.writeText(code.textContent || '');
        button.textContent = 'Copied';
        setTimeout(() => { button.textContent = 'Copy'; }, 1200);
      } catch {
        button.textContent = 'Failed';
        setTimeout(() => { button.textContent = 'Copy'; }, 1200);
      }
    };
    button.addEventListener('click', onClick);
    pre.appendChild(button);
    cleanups.push(() => button.removeEventListener('click', onClick));
  }
  return cleanups;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function activateAnchors(root) {
  const cleanups = [];
  for (const heading of root.querySelectorAll('h2[id], h3[id], h4[id]')) {
    if (heading.querySelector('.rn-docs-anchor')) continue;
    const anchor = document.createElement('a');
    anchor.href = `#${heading.id}`;
    anchor.className = 'rn-docs-anchor ms-2 text-body-secondary';
    anchor.setAttribute('aria-label', `Link to ${heading.textContent}`);
    anchor.textContent = '#';
    heading.appendChild(anchor);
  }
  return cleanups;
}

function trackVisibleHeadings(root) {
  const tocLinks = Array.from(document.querySelectorAll('[data-docs-toc-list] a[href^="#"]'));
  if (!tocLinks.length || typeof IntersectionObserver !== 'function') return () => {};
  const byId = new Map(tocLinks.map((link) => [decodeURIComponent(link.hash.slice(1)), link]));
  const observer = new IntersectionObserver((entries) => {
    const visible = entries
      .filter((entry) => entry.isIntersecting)
      .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
    if (!visible) return;
    for (const link of tocLinks) link.classList.remove('active');
    byId.get(visible.target.id)?.classList.add('active');
  }, { rootMargin: '-20% 0px -70% 0px', threshold: [0, 1] });
  for (const heading of root.querySelectorAll('h2[id], h3[id], h4[id]')) observer.observe(heading);
  return () => observer.disconnect();
}

export async function mount({ root }) {
  if (!root) return null;
  ensureHeadingIds(root);
  buildToc(root);
  const cleanups = [
    ...enhanceCodeBlocks(root),
    ...activateAnchors(root),
    trackVisibleHeadings(root),
  ];
  root.dispatchEvent(new CustomEvent('rawnode:docs:mounted', { bubbles: true }));
  return () => {
    while (cleanups.length) {
      try { cleanups.pop()(); } catch {}
    }
  };
}

export default { mount };
