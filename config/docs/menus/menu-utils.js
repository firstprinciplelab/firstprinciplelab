'use strict';

// config/docs/menus/menu-utils.js

const EXTERNAL_URL = /^(?:https?:)?\/\//i;
const SPECIAL_URL = /^(?:mailto:|tel:|javascript:|#)/i;

function clean(value) {
  return String(value ?? '').trim();
}

function slug(value) {
  return clean(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'menu-item';
}

export function normalizeBasePath(value = '/docs/1.x') {
  const normalized = `/${clean(value).replace(/^\/+|\/+$/g, '')}`;
  return normalized === '/' ? '/docs/1.x' : normalized;
}

export function resolveMenuHref(basePath, value) {
  const href = clean(value);
  if (!href) return '';

  if (EXTERNAL_URL.test(href) || SPECIAL_URL.test(href)) return href;
  if (href === '/') return '/';
  if (href.startsWith('/')) return href.replace(/\/{2,}/g, '/');

  const base = normalizeBasePath(basePath).replace(/\/+$/g, '');
  const path = href.replace(/^\/+/, '');
  return `${base}/${path}`.replace(/\/{2,}/g, '/');
}

function compact(object) {
  return Object.fromEntries(
    Object.entries(object).filter(([, value]) => {
      if (value === undefined || value === null) return false;
      if (typeof value === 'string' && value === '') return false;
      if (Array.isArray(value) && value.length === 0) return false;
      return true;
    }),
  );
}

export function createDocsMenuBuilder(options = {}) {
  const basePath = normalizeBasePath(options.basePath || '/docs/1.x');

  function header(id, label, config = {}) {
    return compact({
      id: clean(id) || `header-${slug(label)}`,
      type: 'header',
      label: clean(label),
      hidden: config.hidden === true,
      className: clean(config.className),
    });
  }

  function divider(id, config = {}) {
    return compact({
      id: clean(id) || `divider-${Date.now()}`,
      type: 'divider',
      hidden: config.hidden === true,
      className: clean(config.className),
    });
  }

  function link(id, label, path, config = {}) {
    const href = resolveMenuHref(basePath, path);
    const external = EXTERNAL_URL.test(href);

    return compact({
      id: clean(id) || slug(label),
      label: clean(label),
      href,
      icon: clean(config.icon),
      description: clean(config.description),
      badge: clean(config.badge),
      badgeTone: clean(config.badgeTone),
      keywords: Array.isArray(config.keywords)
        ? config.keywords.map(clean).filter(Boolean)
        : undefined,
      target: clean(config.target) || (external ? '_blank' : undefined),
      rel: clean(config.rel) || (external ? 'noopener noreferrer' : undefined),
      disabled: config.disabled === true,
      hidden: config.hidden === true,
      className: clean(config.className),
      matchDescendants: config.matchDescendants === true,
    });
  }

  function group(id, label, config = {}) {
    return compact({
      id: clean(id) || slug(label),
      label: clean(label),
      icon: clean(config.icon),
      description: clean(config.description),
      badge: clean(config.badge),
      badgeTone: clean(config.badgeTone),
      keywords: Array.isArray(config.keywords)
        ? config.keywords.map(clean).filter(Boolean)
        : undefined,
      disabled: config.disabled === true,
      hidden: config.hidden === true,
      className: clean(config.className),
      matchDescendants: config.matchDescendants !== false,
      children: Array.isArray(config.children)
        ? config.children.filter(Boolean)
        : [],
    });
  }

  return Object.freeze({
    basePath,
    header,
    divider,
    link,
    group,
  });
}

export function pruneHiddenMenu(items) {
  if (!Array.isArray(items)) return [];

  return items
    .filter((item) => item && item.hidden !== true)
    .map((item) => {
      if (!Array.isArray(item.children)) return item;

      return {
        ...item,
        children: pruneHiddenMenu(item.children),
      };
    });
}

export function validateDocsMenu(items, options = {}) {
  const maxDepth = Number.isInteger(options.maxDepth) ? options.maxDepth : 12;
  const ids = new Set();
  const internalHrefs = new Set();
  const errors = [];

  function visit(nodes, depth, trail) {
    if (!Array.isArray(nodes)) {
      errors.push(`${trail || 'root'} must be an array.`);
      return;
    }

    if (depth > maxDepth) {
      errors.push(`${trail || 'root'} exceeds maximum depth ${maxDepth}.`);
      return;
    }

    for (const [index, node] of nodes.entries()) {
      const location = `${trail || 'root'}[${index}]`;

      if (!node || typeof node !== 'object') {
        errors.push(`${location} must be an object.`);
        continue;
      }

      const id = clean(node.id);
      if (!id) errors.push(`${location} is missing a stable id.`);
      if (id && ids.has(id)) errors.push(`${location} duplicates id '${id}'.`);
      if (id) ids.add(id);

      if (node.type === 'header') {
        if (!clean(node.label)) errors.push(`${location} header requires a label.`);
        continue;
      }

      if (node.type === 'divider') continue;

      if (!clean(node.label)) errors.push(`${location} requires a label.`);

      const hasChildren = Array.isArray(node.children) && node.children.length > 0;
      const href = clean(node.href);

      if (!hasChildren && !href && node.disabled !== true) {
        errors.push(`${location} requires href, children, or disabled=true.`);
      }

      if (href && href.startsWith('/') && href !== '/') {
        if (internalHrefs.has(href)) {
          errors.push(`${location} duplicates internal href '${href}'.`);
        }
        internalHrefs.add(href);
      }

      if (EXTERNAL_URL.test(href)) {
        if (node.target !== '_blank') {
          errors.push(`${location} external links should use target='_blank'.`);
        }
        if (!String(node.rel || '').includes('noopener')) {
          errors.push(`${location} external links should include rel='noopener noreferrer'.`);
        }
      }

      if (hasChildren) {
        visit(node.children, depth + 1, `${location}.children`);
      }
    }
  }

  visit(items, 0, 'menu');

  if (errors.length > 0) {
    const error = new Error(
      `Invalid documentation menu:\n- ${errors.join('\n- ')}`,
    );
    error.code = 'DOCS_MENU_INVALID';
    error.details = errors;
    throw error;
  }

  return true;
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);

  for (const child of Object.values(value)) {
    deepFreeze(child, seen);
  }

  return Object.freeze(value);
}

export function finalizeDocsMenu(items, options = {}) {
  const menu = pruneHiddenMenu(items);
  validateDocsMenu(menu, options);
  return deepFreeze(menu);
}
