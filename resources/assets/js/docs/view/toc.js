'use strict';

export function createTocObserver(root, { scope = null } = {}) {
  const headings = [...(root?.querySelectorAll?.('h2[id],h3[id],h4[id]') || [])];
  if (!headings.length || typeof IntersectionObserver !== 'function') return { dispose() {} };
  const document = root.ownerDocument;
  const activate = (id) => {
    for (const link of document.querySelectorAll('#docs-toc-nav a[href^="#"],#docs-mobile-toc-nav a[href^="#"],#docs-offcanvas-toc-nav a[href^="#"]')) {
      const active = decodeURIComponent(String(link.hash || '').slice(1)) === id;
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  };
  const observer = new IntersectionObserver((entries) => {
    const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
    if (visible?.target?.id) activate(visible.target.id);
  }, { rootMargin: '-15% 0px -70% 0px', threshold: [0, 1] });
  for (const heading of headings) observer.observe(heading);
  const dispose = () => observer.disconnect();
  scope?.own?.(dispose, { label: 'view-docs-toc-observer' });
  return { dispose };
}
