'use strict';

export function mountToc(root = document, options = {}) {
  const article = root.querySelector?.('[data-rn-docs-article]') || root;
  const container = document.querySelector('[data-rn-docs-toc]');
  if (!article || !container) return () => {};

  const headings = Array.from(article.querySelectorAll('h2, h3')).slice(0, 128);
  const used = new Set();
  const links = [];
  for (const heading of headings) {
    if (!heading.id) heading.id = stableHeadingId(heading.textContent, used);
    else used.add(heading.id);
    const link = document.createElement('a');
    link.href = `#${encodeURIComponent(heading.id)}`;
    link.textContent = String(heading.textContent || '').trim();
    link.dataset.level = heading.tagName.toLowerCase();
    if (heading.tagName === 'H3') link.classList.add('ms-3');
    container.appendChild(link);
    links.push([heading, link]);
  }

  let observer = null;
  if (typeof IntersectionObserver === 'function') {
    observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (!visible) return;
      for (const [, link] of links) link.classList.toggle('is-active', link.hash === `#${visible.target.id}`);
      options.state?.activeHeading?.(visible.target.id);
    }, { rootMargin: '-15% 0px -70% 0px', threshold: [0, 1] });
    for (const [heading] of links) observer.observe(heading);
  }

  return () => {
    try { observer?.disconnect(); } catch {}
    container.replaceChildren();
  };
}

export function stableHeadingId(text, used = new Set()) {
  const base = String(text || 'section').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'section';
  let value = base;
  let suffix = 2;
  while (used.has(value)) value = `${base}-${suffix++}`;
  used.add(value);
  return value;
}

export default mountToc;
