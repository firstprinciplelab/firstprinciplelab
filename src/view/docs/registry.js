'use strict';

// src/view/docs/registry.js
//
// Enterprise documentation-shell resolver.
// Supports arbitrarily nested documentation contexts with inherited chrome,
// components, slots, metadata and navigation.

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function toPosix(value) {
  return String(value ?? '').replace(/\\/g, '/');
}

function trimSlashes(value) {
  return String(value ?? '')
    .trim()
    .replace(/^\/+/, '')
    .replace(/\/+$/, '');
}

function ensureLeadingSlash(value) {
  const selected = String(value ?? '').trim();
  if (!selected) return '/';
  return selected.startsWith('/') ? selected : `/${selected}`;
}

function stripKnownExt(value) {
  return String(value ?? '').replace(/\.(md|rnv)$/i, '');
}

function normalizeViewName(value) {
  return toPosix(stripKnownExt(value))
    .replace(/\/{2,}/g, '/')
    .replace(/^\/+/, '');
}

function normalizeDocKey(value) {
  let selected = normalizeViewName(value);

  if (selected.startsWith('docs/')) selected = selected.slice(5);
  selected = trimSlashes(selected);

  if (!selected || selected === 'index') return '';

  if (selected.endsWith('/index')) {
    selected = selected.slice(0, -('/index'.length));
  }

  return trimSlashes(selected);
}

function normalizePathname(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '/';

  if (
    /^(?:[a-z]+:)?\/\//i.test(raw) ||
    raw.startsWith('mailto:') ||
    raw.startsWith('tel:')
  ) {
    return raw;
  }

  const clean = ensureLeadingSlash(raw).replace(/\/{2,}/g, '/');
  return clean !== '/' ? clean.replace(/\/+$/, '') : clean;
}

function isExternalHref(value) {
  const selected = String(value ?? '').trim();
  return (
    /^(?:[a-z]+:)?\/\//i.test(selected) ||
    selected.startsWith('mailto:') ||
    selected.startsWith('tel:')
  );
}

function joinUrl(basePath, docKey) {
  const base = normalizePathname(basePath || '/docs');
  const doc = trimSlashes(docKey);

  if (!doc) return base;
  return `${base}/${doc}`.replace(/\/{2,}/g, '/');
}

function mergeClassNames(...values) {
  const tokens = [];

  for (const value of values) {
    if (!value) continue;

    if (Array.isArray(value)) {
      const nested = mergeClassNames(...value);
      if (nested) {
        for (const token of nested.split(/\s+/)) {
          if (token && !tokens.includes(token)) tokens.push(token);
        }
      }
      continue;
    }

    for (const token of String(value).split(/\s+/).filter(Boolean)) {
      if (!tokens.includes(token)) tokens.push(token);
    }
  }

  return tokens.join(' ');
}

function pickArray(value) {
  if (value === undefined || value === null || value === '') return [];
  return Array.isArray(value) ? value : [value];
}

function cloneDeep(value, seen = new WeakMap()) {
  if (Array.isArray(value)) {
    if (seen.has(value)) return seen.get(value);
    const out = [];
    seen.set(value, out);
    for (const entry of value) out.push(cloneDeep(entry, seen));
    return out;
  }

  if (isPlainObject(value)) {
    if (seen.has(value)) return seen.get(value);
    const out = Object.create(null);
    seen.set(value, out);
    for (const key of Object.keys(value)) out[key] = cloneDeep(value[key], seen);
    return out;
  }

  return value;
}

function deepMerge(...objects) {
  const out = Object.create(null);

  for (const object of objects) {
    if (!isPlainObject(object)) continue;

    for (const [key, value] of Object.entries(object)) {
      if (key === '__proto__' || key === 'prototype' || key === 'constructor') continue;
      if (value === undefined) continue;

      if (isPlainObject(value) && isPlainObject(out[key])) {
        out[key] = deepMerge(out[key], value);
      } else if (isPlainObject(value)) {
        out[key] = deepMerge(value);
      } else if (Array.isArray(value)) {
        out[key] = value.map((entry) => cloneDeep(entry));
      } else {
        out[key] = value;
      }
    }
  }

  return out;
}

function firstDefined(...values) {
  for (const value of values) {
    if (value !== undefined) return value;
  }
  return undefined;
}

function resolveSyncValue(value, context, fallback = undefined) {
  if (typeof value !== 'function') {
    return value === undefined ? fallback : value;
  }

  try {
    const result = value(context);
    // Async config callbacks are intentionally rejected here. The public
    // createDocsResolver() remains async, but shell configuration should be
    // deterministic and cheap during view rendering.
    if (result && typeof result.then === 'function') return fallback;
    return result === undefined ? fallback : result;
  } catch {
    return fallback;
  }
}

function normalizeNavItems(items, basePath, context = {}) {
  const resolved = resolveSyncValue(items, context, []);
  if (!Array.isArray(resolved)) return [];

  return resolved.map((entry) => {
    const item = isPlainObject(entry)
      ? { ...entry }
      : { label: String(entry ?? ''), doc: String(entry ?? '') };

    const docKey = hasOwn(item, 'doc') ? normalizeDocKey(item.doc) : null;

    let href = item.href != null
      ? String(item.href)
      : (docKey != null ? joinUrl(basePath, docKey) : '#');

    if (!isExternalHref(href) && href !== '#') href = normalizePathname(href);

    const children = normalizeNavItems(item.children, basePath, context);
    const target = item.target ?? (isExternalHref(href) ? '_blank' : null);

    return {
      ...item,
      label: String(item.label ?? item.title ?? item.name ?? docKey ?? 'Untitled'),
      href,
      docKey,
      target,
      rel: item.rel ?? (target === '_blank' ? 'noopener noreferrer' : null),
      icon: item.icon ?? null,
      badge: item.badge ?? null,
      children,
    };
  });
}

function annotateNavItems(items, currentPath) {
  return items.map((item) => {
    const children = annotateNavItems(item.children || [], currentPath);
    const hrefPath = isExternalHref(item.href)
      ? item.href
      : normalizePathname(item.href);

    const exact = hrefPath !== '#' && hrefPath === currentPath;
    const prefixActive = Boolean(
      item.matchDescendants === true &&
      hrefPath !== '#' &&
      !isExternalHref(hrefPath) &&
      currentPath.startsWith(`${hrefPath}/`),
    );

    const isActive = Boolean(item.isActive ?? item.active ?? exact ?? prefixActive) || exact || prefixActive;
    const childActive = children.some((child) => child.isActive || child.isOpen);
    const isOpen = Boolean(item.isOpen ?? item.open ?? childActive ?? isActive) || childActive || isActive;

    return {
      ...item,
      children,
      isActive,
      isOpen,
      classes: mergeClassNames(
        item.className,
        item.class,
        children.length ? 'has-submenu has-subnav' : '',
        isOpen ? 'is-open' : '',
        isActive ? 'is-active' : '',
      ),
    };
  });
}

function childCollection(node) {
  if (!isPlainObject(node)) return Object.create(null);

  const candidates = [
    node.children,
    node.modules,
    node.subsections,
    node.contexts,
  ];

  for (const candidate of candidates) {
    if (isPlainObject(candidate)) return candidate;
  }

  return Object.create(null);
}

function stripTreeFields(node) {
  if (!isPlainObject(node)) return Object.create(null);

  const out = Object.create(null);

  for (const [key, value] of Object.entries(node)) {
    if (
      key === 'children' ||
      key === 'modules' ||
      key === 'subsections' ||
      key === 'contexts'
    ) {
      continue;
    }

    out[key] = cloneDeep(value);
  }

  return out;
}

function flattenSectionTree(config) {
  const roots = isPlainObject(config?.sections) ? config.sections : Object.create(null);
  const entries = [];
  const seen = new WeakSet();

  function visit(localKey, rawNode, parent = null, ancestry = []) {
    if (!isPlainObject(rawNode)) return null;
    if (seen.has(rawNode)) return null;
    seen.add(rawNode);

    const key = String(rawNode.key ?? localKey ?? '').trim();
    if (!key) return null;

    const fullKey = parent ? `${parent.fullKey}.${key}` : key;
    const depth = parent ? parent.depth + 1 : 0;

    const entry = {
      key,
      fullKey,
      depth,
      parent,
      ancestry: ancestry.slice(),
      raw: rawNode,
      children: [],
    };

    entries.push(entry);

    for (const [childKey, childNode] of Object.entries(childCollection(rawNode))) {
      const child = visit(childKey, childNode, entry, [...ancestry, entry]);
      if (child) entry.children.push(child);
    }

    return entry;
  }

  for (const [key, node] of Object.entries(roots)) visit(key, node);
  return entries;
}

function matchesExplicit(entry, explicitKey) {
  if (!explicitKey) return false;
  const normalized = String(explicitKey).trim();
  return entry.fullKey === normalized || entry.key === normalized;
}

function bestDocPrefixLength(value, prefixes) {
  if (!value) return 0;
  let best = 0;

  for (const rawPrefix of pickArray(prefixes)) {
    const prefix = trimSlashes(normalizeDocKey(rawPrefix));
    if (!prefix) continue;

    if (value === prefix || value.startsWith(`${prefix}/`)) {
      best = Math.max(best, prefix.length);
    }
  }

  return best;
}

function bestPathPrefixLength(value, prefixes) {
  if (!value) return 0;
  let best = 0;

  for (const rawPrefix of pickArray(prefixes)) {
    const prefix = normalizePathname(rawPrefix);
    if (!prefix || prefix === '/') continue;

    if (value === prefix || value.startsWith(`${prefix}/`)) {
      best = Math.max(best, prefix.length);
    }
  }

  return best;
}

function explicitContextKey(context) {
  return String(
    context?.compiled?.meta?.docsNode ??
    context?.compiled?.meta?.docsContext ??
    context?.compiled?.meta?.docsSection ??
    context?.compiled?.meta?.section ??
    context?.data?.docsNode ??
    context?.data?.docsContext ??
    context?.data?.docsSection ??
    context?.data?.section ??
    '',
  ).trim();
}

function scoreEntry(entry, context, explicitKey) {
  const node = entry.raw;
  const match = isPlainObject(node.match) ? node.match : Object.create(null);
  let score = 0;

  if (matchesExplicit(entry, explicitKey)) {
    score = Math.max(score, 2_000_000 + entry.depth);
  }

  if (typeof match.test === 'function') {
    try {
      if (match.test(context) === true) {
        score = Math.max(score, 1_500_000 + entry.depth);
      }
    } catch {}
  }

  const matchKey = firstDefined(match.context, match.node, match.section);
  if (explicitKey && matchKey && String(matchKey).trim() === explicitKey) {
    score = Math.max(score, 1_250_000 + entry.depth);
  }

  const docScore = bestDocPrefixLength(
    context.docKey,
    firstDefined(match.docPrefix, node.docPrefix),
  );
  if (docScore > 0) {
    score = Math.max(score, 600_000 + (docScore * 100) + entry.depth);
  }

  const viewScore = bestDocPrefixLength(
    context.viewKey,
    firstDefined(match.viewPrefix, node.viewPrefix),
  );
  if (viewScore > 0) {
    score = Math.max(score, 400_000 + (viewScore * 100) + entry.depth);
  }

  const pathScore = bestPathPrefixLength(
    context.currentPath,
    firstDefined(match.pathPrefix, node.pathPrefix),
  );
  if (pathScore > 0) {
    score = Math.max(score, 200_000 + (pathScore * 100) + entry.depth);
  }

  return score;
}

function pickEntry(config, context) {
  const entries = flattenSectionTree(config);
  if (!entries.length) return null;

  const explicitKey = explicitContextKey(context);
  const defaultKey = String(config?.defaultSection ?? '').trim();

  let fallback = null;
  let best = null;
  let bestScore = 0;

  for (const entry of entries) {
    const match = isPlainObject(entry.raw.match)
      ? entry.raw.match
      : Object.create(null);

    if (
      !fallback &&
      (match.root === true || entry.fullKey === defaultKey || entry.key === defaultKey)
    ) {
      fallback = entry;
    }

    const score = scoreEntry(entry, context, explicitKey);

    if (
      score > bestScore ||
      (score === bestScore && best && entry.depth > best.depth)
    ) {
      best = entry;
      bestScore = score;
    }
  }

  return best || fallback || entries[0];
}

function chainFor(entry) {
  if (!entry) return [];
  return [...entry.ancestry, entry];
}

function mergeNodeChain(chain, context) {
  let merged = Object.create(null);
  let effectiveNav;
  const bodyClasses = [];

  for (const entry of chain) {
    const node = stripTreeFields(entry.raw);
    const hasNav = hasOwn(node, 'nav');
    const navMode = String(node.navMode ?? 'replace').trim().toLowerCase();
    const nodeNav = hasNav
      ? resolveSyncValue(node.nav, context, [])
      : undefined;

    delete node.nav;
    delete node.navMode;

    merged = deepMerge(merged, node);

    if (hasNav) {
      if (navMode === 'append') {
        effectiveNav = [
          ...(Array.isArray(effectiveNav) ? effectiveNav : []),
          ...(Array.isArray(nodeNav) ? cloneDeep(nodeNav) : []),
        ];
      } else if (navMode === 'prepend') {
        effectiveNav = [
          ...(Array.isArray(nodeNav) ? cloneDeep(nodeNav) : []),
          ...(Array.isArray(effectiveNav) ? effectiveNav : []),
        ];
      } else if (navMode === 'inherit') {
        // Keep the nearest ancestor navigation unchanged.
      } else {
        effectiveNav = Array.isArray(nodeNav) ? cloneDeep(nodeNav) : [];
      }
    }

    if (entry.raw.bodyClass) bodyClasses.push(entry.raw.bodyClass);
  }

  if (effectiveNav !== undefined) merged.nav = effectiveNav;
  merged.bodyClass = mergeClassNames(...bodyClasses, merged.bodyClass);

  return merged;
}

function defaultHomeFor(entry, merged, basePath) {
  if (merged.home) return normalizePathname(merged.home);

  const match = isPlainObject(entry?.raw?.match)
    ? entry.raw.match
    : Object.create(null);

  const docPrefix = pickArray(
    firstDefined(merged.rootDoc, match.docPrefix, merged.docPrefix),
  )[0];

  if (docPrefix) return joinUrl(basePath, normalizeDocKey(docPrefix));

  const fallbackKey = entry?.fullKey
    ? entry.fullKey.split('.').filter((part) => part !== 'framework').join('/')
    : '';

  return joinUrl(basePath, fallbackKey);
}

function summarizeEntry(entry, basePath) {
  if (!entry) return null;

  const node = stripTreeFields(entry.raw);

  return {
    key: entry.key,
    fullKey: entry.fullKey,
    depth: entry.depth,
    title: node.title ?? node.label ?? node.name ?? entry.key,
    subtitle: node.subtitle ?? null,
    icon: node.icon ?? node.chrome?.logo?.icon ?? null,
    home: defaultHomeFor(entry, node, basePath),
    bodyClass: node.bodyClass ?? null,
  };
}

function normalizeComponent(value, fallback = null) {
  if (value === false || value === null) return null;
  if (typeof value === 'string' && value.trim()) return value.trim();

  if (isPlainObject(value)) {
    const selected = value.component ?? value.view ?? value.name;
    return typeof selected === 'string' && selected.trim()
      ? selected.trim()
      : fallback;
  }

  return fallback;
}

function flatMetaOverrides(meta = {}) {
  if (!isPlainObject(meta)) return Object.create(null);

  const out = Object.create(null);

  if (meta.docsBrand !== undefined) out.brand = meta.docsBrand;
  if (meta.docsHome !== undefined) out.home = meta.docsHome;
  if (meta.docsBodyClass !== undefined) out.bodyClass = meta.docsBodyClass;
  if (meta.docsLayout !== undefined) out.layout = meta.docsLayout;

  const sidebar = Object.create(null);
  if (meta.sidebarLogo !== undefined) sidebar.logo = meta.sidebarLogo;
  if (meta.sidebarMeta !== undefined) sidebar.meta = meta.sidebarMeta;
  if (meta.sidebarSummary !== undefined) sidebar.summary = meta.sidebarSummary;
  if (meta.sidebarNav !== undefined) sidebar.nav = meta.sidebarNav;
  if (meta.sidebarFooter !== undefined) sidebar.footer = meta.sidebarFooter;
  if (Object.keys(sidebar).length) out.sidebar = sidebar;

  return out;
}

function pageOverrides(context) {
  const compiledMeta = isPlainObject(context?.compiled?.meta)
    ? context.compiled.meta
    : Object.create(null);

  const data = isPlainObject(context?.data)
    ? context.data
    : Object.create(null);

  return deepMerge(
    flatMetaOverrides(compiledMeta),
    isPlainObject(compiledMeta.docs) ? compiledMeta.docs : null,
    isPlainObject(data.docs) ? data.docs : null,
    isPlainObject(data.docsOverrides) ? data.docsOverrides : null,
    {
      sidebar: isPlainObject(data.docsSidebar) ? data.docsSidebar : undefined,
      chrome: isPlainObject(data.docsChrome) ? data.docsChrome : undefined,
      slots: isPlainObject(data.docsSlots) ? data.docsSlots : undefined,
      meta: isPlainObject(data.docsMeta) ? data.docsMeta : undefined,
    },
  );
}

function normalizeSidebar(defaults, merged) {
  const defaultSidebar = isPlainObject(defaults?.sidebar)
    ? defaults.sidebar
    : Object.create(null);

  const selected = deepMerge(defaultSidebar, merged.sidebar || {});

  return {
    logo: normalizeComponent(selected.logo, 'components/docs/partials/logo'),
    meta: normalizeComponent(selected.meta, 'components/docs/partials/meta'),
    summary: normalizeComponent(selected.summary, 'docs.partials.section-summary'),
    nav: normalizeComponent(selected.nav, 'components/docs/partials/sidebar-nav'),
    footer: normalizeComponent(selected.footer, 'components/docs/partials/footer'),
  };
}

function buildBreadcrumbs(chain, basePath, currentTitle, currentPath) {
  const out = [];

  for (const entry of chain) {
    const summary = summarizeEntry(entry, basePath);
    if (!summary) continue;

    if (out.some((item) => item.href === summary.home)) continue;

    out.push({
      label: summary.title,
      href: summary.home,
      key: summary.fullKey,
      current: false,
    });
  }

  if (currentTitle) {
    const last = out[out.length - 1];

    if (!last || last.href !== currentPath || last.label !== currentTitle) {
      out.push({
        label: currentTitle,
        href: currentPath,
        key: null,
        current: true,
      });
    } else {
      last.current = true;
    }
  }

  return out;
}

export function resolveDocsShell(config = {}, context = {}) {
  const basePath = normalizePathname(config.basePath || '/docs');
  const viewKey = normalizeDocKey(context.viewName);
  const docKey = normalizeDocKey(
    context?.data?.docPath ??
    context?.compiled?.meta?.docPath ??
    context?.compiled?.meta?.slug ??
    viewKey,
  );

  const currentPath = normalizePathname(
    context?.data?.docsCurrentPath ?? joinUrl(basePath, docKey),
  );

  const resolverContext = {
    ...context,
    basePath,
    viewKey,
    docKey,
    currentPath,
  };

  const entry = pickEntry(config, resolverContext);

  if (!entry) {
    return {
      docsBasePath: basePath,
      docsCurrentPath: currentPath,
      docsCurrentDocKey: docKey,
      docsSection: null,
      docsNode: null,
      docsRootSection: null,
      docsParent: null,
      docsAncestors: [],
      docsTrail: [],
      docsChildren: [],
      docsSiblings: [],
      docsDepth: 0,
      docsShell: null,
      docsChrome: Object.create(null),
      docsSidebar: null,
      docsSlots: Object.create(null),
      docsNavTree: [],
      docsBreadcrumbs: [],
      layout: config.defaultLayout ?? null,
      meta: null,
    };
  }

  const chain = chainFor(entry);
  const defaults = isPlainObject(config.defaults)
    ? config.defaults
    : Object.create(null);

  const inherited = mergeNodeChain(chain, resolverContext);
  const overrides = pageOverrides(context);
  const merged = deepMerge(inherited, overrides);

  const docsSidebar = normalizeSidebar(defaults, merged);
  const docsChrome = deepMerge(
    isPlainObject(defaults.chrome) ? defaults.chrome : null,
    isPlainObject(merged.chrome) ? merged.chrome : null,
  );

  const docsSlots = deepMerge(
    isPlainObject(defaults.slots) ? defaults.slots : null,
    isPlainObject(merged.slots) ? merged.slots : null,
  );

  const navBasePath = normalizePathname(merged.navBasePath || basePath);
  const navSource = Array.isArray(context?.data?.docsNavTree)
    ? context.data.docsNavTree
    : (merged.nav || []);

  const docsNavTree = annotateNavItems(
    normalizeNavItems(navSource, navBasePath, resolverContext),
    currentPath,
  );

  const docsHome = defaultHomeFor(entry, merged, basePath);
  const docsNode = {
    ...merged,
    key: entry.key,
    fullKey: entry.fullKey,
    depth: entry.depth,
    home: docsHome,
  };

  const docsSection = docsNode;
  const docsRootSection = summarizeEntry(chain[0], basePath);
  const docsParent = summarizeEntry(entry.parent, basePath);
  const docsAncestors = entry.ancestry.map((ancestor) => summarizeEntry(ancestor, basePath));
  const docsTrail = chain.map((node) => summarizeEntry(node, basePath));
  const docsChildren = entry.children.map((child) => summarizeEntry(child, basePath));
  const docsSiblings = entry.parent
    ? entry.parent.children.map((sibling) => summarizeEntry(sibling, basePath))
    : flattenSectionTree(config)
      .filter((candidate) => candidate.depth === 0)
      .map((candidate) => summarizeEntry(candidate, basePath));

  const compiledMeta = isPlainObject(context?.compiled?.meta)
    ? context.compiled.meta
    : Object.create(null);

  const currentTitle =
    context?.data?.title ??
    compiledMeta.title ??
    context?.compiled?.title ??
    docsNode.title ??
    null;

  const docsBreadcrumbs = buildBreadcrumbs(
    chain,
    basePath,
    currentTitle,
    currentPath,
  );

  const meta = deepMerge(
    isPlainObject(defaults.meta) ? defaults.meta : null,
    isPlainObject(merged.meta) ? merged.meta : null,
  );

  meta.bodyClass = mergeClassNames(
    defaults.bodyClass,
    merged.bodyClass,
    meta.bodyClass,
  );

  const docsShell = {
    ...docsNode,
    basePath,
    currentPath,
    currentDocKey: docKey,
    nodeKey: entry.fullKey,
    chrome: docsChrome,
    slots: docsSlots,
  };

  return {
    layout: merged.layout ?? config.defaultLayout ?? null,
    meta,
    docsBasePath: basePath,
    docsCurrentPath: currentPath,
    docsCurrentDocKey: docKey,
    docsSection,
    docsNode,
    docsNodeKey: entry.fullKey,
    docsRootSection,
    docsParent,
    docsAncestors,
    docsTrail,
    docsChildren,
    docsSiblings,
    docsDepth: entry.depth,
    docsBreadcrumbs,
    docsShell,
    docsChrome,
    docsSidebar,
    docsSlots,
    docsNavTree,
  };
}

export function createDocsResolver(config = {}) {
  return async function docsResolver(context = {}) {
    return resolveDocsShell(config, context);
  };
}

export default {
  resolveDocsShell,
  createDocsResolver,
};