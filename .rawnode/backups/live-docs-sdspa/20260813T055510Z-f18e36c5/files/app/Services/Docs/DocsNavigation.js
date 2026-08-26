'use strict';

import { escapeAttr, escapeHtml, safeUrl } from './DocsSecurity.js';

export class DocsNavigation {
  constructor(catalog, config = {}) {
    this.catalog = catalog;
    this.config = config;
  }

  renderSidebar(currentPath) {
    const sections = this.catalog.sections();
    return sections.map((section) => {
      const items = section.pages.map((page) => {
        const active = page.route === currentPath;
        return `<li class="menu-item${active ? ' active' : ''}" data-rn-docs-nav-item><a class="menu-link" href="${escapeAttr(page.route)}" data-rn-sdspa${active ? ' aria-current="page"' : ''}><span class="menu-icon icon-base ti tabler-point"></span><span>${escapeHtml(page.title)}</span></a></li>`;
      }).join('');
      return `<li class="menu-header small"><span class="menu-header-text">${escapeHtml(section.title)}</span></li>${items}`;
    }).join('');
  }

  renderBreadcrumbs(page) {
    const parts = page.breadcrumbs.map((crumb, index) => {
      const last = index === page.breadcrumbs.length - 1;
      return last
        ? `<li class="breadcrumb-item active" aria-current="page">${escapeHtml(crumb.title)}</li>`
        : `<li class="breadcrumb-item"><a href="${escapeAttr(crumb.href)}" data-rn-sdspa>${escapeHtml(crumb.title)}</a></li>`;
    });
    return `<nav aria-label="Breadcrumb"><ol class="breadcrumb mb-0">${parts.join('')}</ol></nav>`;
  }

  renderPreviousNext(page) {
    const previous = page.previous
      ? `<a class="rn-docs-pager rn-docs-pager-prev" href="${escapeAttr(page.previous.href)}" data-rn-sdspa><span class="small text-body-secondary">Previous</span><strong>${escapeHtml(page.previous.title)}</strong></a>`
      : '<span></span>';
    const next = page.next
      ? `<a class="rn-docs-pager rn-docs-pager-next text-end" href="${escapeAttr(page.next.href)}" data-rn-sdspa><span class="small text-body-secondary">Next</span><strong>${escapeHtml(page.next.title)}</strong></a>`
      : '<span></span>';
    return `<nav class="rn-docs-pager-grid" aria-label="Documentation pagination">${previous}${next}</nav>`;
  }

  renderVersionOptions(current) {
    return (this.config.versions || []).map((version) => `<option value="${escapeAttr(version)}"${version === current ? ' selected' : ''}>${escapeHtml(version)}</option>`).join('');
  }

  renderLocaleOptions(current) {
    return (this.config.locales || []).map((locale) => `<option value="${escapeAttr(locale)}"${locale === current ? ' selected' : ''}>${escapeHtml(locale.toUpperCase())}</option>`).join('');
  }

  renderEditLink(page) {
    const base = String(process.env.DOCS_EDIT_BASE_URL || '').trim();
    if (!base) return '';
    const href = safeUrl(`${base.replace(/\/$/, '')}/${page.sourcePath}`, { fallback: '' });
    return href ? `<a class="btn btn-sm btn-outline-secondary" href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">Edit this page</a>` : '';
  }
}

export default DocsNavigation;
