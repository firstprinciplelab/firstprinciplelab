'use strict';

import defaultNavigation from '../../../config/docs-navigation.js';

const BLOCKED = new Set(['__proto__', 'prototype', 'constructor']);

export class DocsNavigation {
  constructor(config = defaultNavigation) {
    this.config = sanitizeConfig(config || defaultNavigation);
    this.versions = Object.freeze([...(this.config.versions || ['1.x'])]);
    this.defaultVersion = this.config.defaultVersion || this.versions[0] || '1.x';
    this.tree = Object.freeze(this.config.tree || []);
  }

  forRequest(req = {}) {
    const version = cleanSegment(req.params?.version || req.query?.version || this.defaultVersion, this.defaultVersion);
    const module = cleanSegment(req.params?.module || req.params?.section || 'introduction', 'introduction');
    const page = cleanPath(req.params?.page || req.params?.slug || '');
    const slug = page ? `${module}/${page}` : module;
    const currentPath = `/docs/${version}/${slug}`.replace(/\/+$/, '');
    return this.context({ version, slug, currentPath });
  }

  context({ version = this.defaultVersion, slug = 'introduction', currentPath = null } = {}) {
    const resolvedVersion = cleanSegment(version, this.defaultVersion);
    const resolvedSlug = cleanPath(slug || 'introduction');
    const path = currentPath || `/docs/${resolvedVersion}/${resolvedSlug}`;
    return {
      docsVersion: resolvedVersion,
      versions: this.versions,
      currentDocSlug: resolvedSlug,
      docsModule: resolvedSlug.split('/')[0] || 'introduction',
      docsSidebarHtml: this.renderSidebar({ version: resolvedVersion, currentPath: path }),
      breadcrumbsHtml: this.renderBreadcrumbs({ version: resolvedVersion, slug: resolvedSlug }),
      searchUrl: `/docs/${resolvedVersion}/search`,
    };
  }

  flatten(version = this.defaultVersion) {
    const output = [];
    const visit = (items, parents = []) => {
      for (const item of items || []) {
        if (!item || item.type === 'header') continue;
        const href = versionize(item.href, version);
        const entry = Object.freeze({
          label: item.label || item.title || href,
          href,
          slug: cleanPath(item.slug || href.replace(/^\/docs\/[^/]+\/?/, '')),
          parents: Object.freeze([...parents]),
        });
        output.push(entry);
        visit(item.children || [], [...parents, entry]);
      }
    };
    visit(this.tree);
    return Object.freeze(output);
  }

  renderSidebar({ version = this.defaultVersion, currentPath = '/' } = {}) {
    const normalizedCurrent = normalizePath(currentPath);
    return renderItems(this.tree, { version, currentPath: normalizedCurrent, depth: 0 });
  }

  renderBreadcrumbs({ version = this.defaultVersion, slug = 'introduction' } = {}) {
    const flat = this.flatten(version);
    const target = flat.find((entry) => entry.slug === slug) || flat.find((entry) => entry.href === `/docs/${version}/${slug}`);
    const entries = [
      { label: 'Docs', href: `/docs/${version}/introduction` },
      ...(target?.parents || []),
      target || { label: titleFromSlug(slug), href: `/docs/${version}/${slug}` },
    ];
    return `<ol class="breadcrumb mb-0">${entries.map((entry, index) => {
      const last = index === entries.length - 1;
      if (last) return `<li class="breadcrumb-item active" aria-current="page">${escapeHtml(entry.label)}</li>`;
      return `<li class="breadcrumb-item"><a href="${escapeAttr(entry.href)}">${escapeHtml(entry.label)}</a></li>`;
    }).join('')}</ol>`;
  }
}

export function createDocsNavigation(config = defaultNavigation) {
  return new DocsNavigation(config);
}

function renderItems(items, context) {
  let html = '';
  for (const item of items || []) {
    if (!item || typeof item !== 'object') continue;
    if (item.type === 'header') {
      html += `<li class="menu-header small"><span class="menu-header-text">${escapeHtml(item.label || '')}</span></li>`;
      continue;
    }
    html += renderNode(item, context);
  }
  return html;
}

function renderNode(item, context) {
  const href = versionize(item.href || '#', context.version);
  const children = Array.isArray(item.children) ? item.children : [];
  const hasChildren = children.length > 0;
  const itemActive = normalizePath(href) === context.currentPath;
  const childHtml = hasChildren ? renderItems(children, { ...context, depth: context.depth + 1 }) : '';
  const childActive = hasChildren && childHtml.includes(' active');
  const classes = ['menu-item'];
  if (itemActive) classes.push('active');
  if (childActive) classes.push('active', 'open');
  const icon = item.icon ? `<i class="menu-icon icon-base ti ${escapeAttr(item.icon)}"></i>` : '';
  const label = `<div>${escapeHtml(item.label || item.title || href)}</div>`;
  const badge = item.badge ? `<div class="badge text-bg-${escapeAttr(item.badge.variant || 'primary')} rounded-pill ms-auto">${escapeHtml(item.badge.text || item.badge)}</div>` : '';
  if (hasChildren) {
    return `<li class="${classes.join(' ')}"><a href="javascript:void(0);" class="menu-link menu-toggle">${icon}${label}${badge}</a><ul class="menu-sub">${childHtml}</ul></li>`;
  }
  const current = itemActive ? ' aria-current="page"' : '';
  return `<li class="${classes.join(' ')}"><a href="${escapeAttr(href)}" class="menu-link"${current}>${icon}${label}${badge}</a></li>`;
}

function versionize(href, version) {
  const input = String(href || '#');
  return input.replace(/^\/docs\/[^/]+\//, `/docs/${version}/`);
}

function normalizePath(value) {
  try {
    const url = new URL(String(value || '/'), 'http://rawnode.local');
    return (url.pathname.replace(/\/+$/, '') || '/');
  } catch {
    return String(value || '/').split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  }
}

function cleanSegment(value, fallback) {
  const normalized = String(value || '').trim();
  return /^[a-z0-9][a-z0-9._-]*$/i.test(normalized) ? normalized : fallback;
}

function cleanPath(value) {
  const normalized = String(value || '').trim().replace(/^\/+|\/+$/g, '');
  if (!normalized) return '';
  if (normalized.includes('..')) return '';
  return normalized
    .split('/')
    .map((part) => cleanSegment(part, ''))
    .filter(Boolean)
    .join('/');
}

function titleFromSlug(slug) {
  return String(slug || 'Introduction')
    .split('/')
    .pop()
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function sanitizeConfig(value) {
  if (!value || typeof value !== 'object') return defaultNavigation;
  const clone = Array.isArray(value) ? [] : {};
  for (const [key, child] of Object.entries(value)) {
    if (BLOCKED.has(key)) continue;
    if (child && typeof child === 'object') clone[key] = sanitizeConfig(child);
    else clone[key] = child;
  }
  return clone;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/`/g, '&#96;');
}

export default DocsNavigation;
