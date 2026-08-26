'use strict';

export function mountAccessibility(context = {}) {
  const controller = new AbortController();
  const signal = controller.signal;
  const target = context.target || document.querySelector('#app');
  const title = document.title || target?.querySelector('h1')?.textContent || 'Documentation page';
  const announcer = document.querySelector('#rn-sdspa-announcer');
  if (announcer) announcer.textContent = `${title} loaded`;

  target?.addEventListener?.('click', (event) => {
    const anchor = event.target?.closest?.('a[href^="#"]');
    if (!anchor) return;
    const id = decodeURIComponent(anchor.hash.slice(1));
    const heading = document.getElementById(id);
    if (!heading) return;
    event.preventDefault();
    heading.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
    history.replaceState(history.state, '', `#${encodeURIComponent(id)}`);
  }, { signal });

  return () => controller.abort();
}

function prefersReducedMotion() { return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true; }
export default mountAccessibility;
