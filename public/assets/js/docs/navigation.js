'use strict';

export function mountNavigation(root = document, context = {}) {
  const controller = new AbortController();
  const signal = controller.signal;
  const state = context.state;
  const diagnostics = context.diagnostics;
  const pathname = globalThis.location?.pathname || '';

  for (const link of document.querySelectorAll('#layout-menu a[href]')) {
    let active = false;
    try { active = new URL(link.href, location.href).pathname === pathname; } catch {}
    link.closest('.menu-item')?.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  }

  const filter = document.querySelector('[data-rn-docs-sidebar-filter]');
  filter?.addEventListener('input', () => {
    const query = String(filter.value || '').trim().toLowerCase();
    for (const item of document.querySelectorAll('[data-rn-docs-nav-item]')) {
      item.dataset.rnDocsSidebarFilterHidden = query && !String(item.textContent || '').toLowerCase().includes(query) ? 'true' : 'false';
    }
  }, { signal });

  document.querySelector('[data-rn-docs-version-switcher]')?.addEventListener('change', (event) => {
    const selected = String(event.target.value || '');
    const parts = location.pathname.split('/').filter(Boolean);
    if (parts[0] === 'docs') parts[1] = selected;
    navigate(parts[0] === 'docs' ? `/${parts.join('/')}` : `/docs/${selected}`);
  }, { signal });

  document.querySelector('[data-rn-docs-locale-switcher]')?.addEventListener('change', (event) => {
    document.documentElement.lang = String(event.target.value || 'en');
    diagnostics?.record('locale:changed', { locale: document.documentElement.lang });
  }, { signal });

  document.addEventListener('docs:version-selected', (event) => navigate(event.detail?.url), { signal });
  document.addEventListener('docs:locale-selected', (event) => {
    document.documentElement.lang = String(event.detail?.locale || 'en');
  }, { signal });

  state?.closeSidebar?.();
  return () => controller.abort();
}

export function navigate(url) {
  if (!url) return;
  if (globalThis.RawNode?.sdspa?.navigate) return globalThis.RawNode.sdspa.navigate(url, { source: 'docs-module' });
  globalThis.location.assign(url);
}

export default mountNavigation;
