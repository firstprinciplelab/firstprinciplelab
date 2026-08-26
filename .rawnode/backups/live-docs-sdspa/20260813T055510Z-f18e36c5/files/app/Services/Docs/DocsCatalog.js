'use strict';

import { DocsNotFoundError } from './DocsError.js';
import { normalizePathname, normalizeSegment } from './DocsSecurity.js';

export class DocsCatalog {
  constructor(config = {}) {
    this.config = config || {};
    this.byPath = new Map();
    this.byId = new Map();
    this.byAlias = new Map();
    this.ordered = [];
    this.install(config.pages || []);
  }

  install(pages = []) {
    if (!Array.isArray(pages)) throw new TypeError('Documentation pages must be an array.');
    const max = 10_000;
    if (pages.length > max) throw new RangeError(`Documentation page count exceeds ${max}.`);

    for (const raw of pages) {
      const page = normalizePage(raw, this.config);
      if (this.byPath.has(page.route)) throw new Error(`Duplicate documentation route: ${page.route}`);
      if (this.byId.has(page.id)) throw new Error(`Duplicate documentation page id: ${page.id}`);
      this.byPath.set(page.route, page);
      this.byId.set(page.id, page);
      for (const alias of page.aliases) {
        if (this.byAlias.has(alias) || this.byPath.has(alias)) throw new Error(`Duplicate documentation alias: ${alias}`);
        this.byAlias.set(alias, page.route);
      }
      this.ordered.push(page);
    }

    this.ordered.sort((left, right) => left.order - right.order || left.route.localeCompare(right.route));
    this.linkNeighbors();
  }

  linkNeighbors() {
    const visible = this.ordered.filter((entry) => entry.visible !== false);
    for (let index = 0; index < visible.length; index++) {
      const page = visible[index];
      page.previous = index > 0 ? publicLink(visible[index - 1]) : null;
      page.next = index + 1 < visible.length ? publicLink(visible[index + 1]) : null;
      page.breadcrumbs = breadcrumbsFor(page, this.config);
      Object.freeze(page);
    }
  }

  resolvePath(pathname, options = {}) {
    const path = normalizePathname(pathname);
    const canonical = this.byAlias.get(path) || path;
    const page = this.byPath.get(canonical);
    if (!page || (page.visible === false && options.includeHidden !== true)) throw new DocsNotFoundError(path);
    return page;
  }

  resolveId(id) {
    const page = this.byId.get(String(id || ''));
    if (!page) throw new DocsNotFoundError(id);
    return page;
  }

  has(pathname) {
    try { this.resolvePath(pathname); return true; } catch { return false; }
  }

  list(options = {}) {
    return this.ordered.filter((page) => options.includeHidden === true || page.visible !== false);
  }

  sections(options = {}) {
    const groups = new Map();
    for (const page of this.list(options)) {
      const key = page.section;
      if (!groups.has(key)) groups.set(key, { id: key, title: page.sectionTitle, pages: [] });
      groups.get(key).pages.push(page);
    }
    return Array.from(groups.values()).map((group) => Object.freeze({
      id: group.id,
      title: group.title,
      pages: Object.freeze(group.pages.slice()),
    }));
  }

  publicEntries() {
    return this.list().map((page) => ({
      id: page.id,
      version: page.version,
      locale: page.locale,
      section: page.section,
      slug: page.slug,
      view: page.view,
      title: page.title,
      description: page.description,
      order: page.order,
      route: page.route,
      canonicalUrl: page.canonicalUrl,
      keywords: page.keywords,
      pageModules: page.pageModules,
      regions: page.regions,
      sourcePath: page.sourcePath,
      contentHash: page.contentHash || null,
      lastModified: page.lastModified || null,
      aliases: page.aliases,
    }));
  }

  applyManifest(entries = []) {
    const byId = new Map((entries || []).map((entry) => [String(entry.id || ''), entry]));
    const nextOrdered = [];

    for (const page of this.ordered) {
      const record = byId.get(page.id);
      const next = Object.freeze({
        ...page,
        contentHash: record?.contentHash || page.contentHash || null,
        lastModified: record?.lastModified || page.lastModified || null,
        sourceBytes: record ? Number(record.sourceBytes || 0) : Number(page.sourceBytes || 0),
      });
      nextOrdered.push(next);
      this.byPath.set(next.route, next);
      this.byId.set(next.id, next);
    }

    this.ordered = nextOrdered;
    return this;
  }
}

function normalizePage(input, config) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Documentation page must be an object.');
  const route = normalizePathname(input.route);
  const id = normalizeSegment(input.id, 'page id');
  const section = normalizeSegment(input.section || 'overview', 'section');
  const slug = normalizeSegment(input.slug || id, 'slug');
  const view = String(input.view || '').trim();
  if (!/^docs(?:\.[A-Za-z0-9_-]+)+$/.test(view)) throw new TypeError(`Invalid documentation view: ${view}`);
  const sourcePath = `resources/views/${view.replaceAll('.', '/')}.md`;
  return {
    id,
    version: normalizeSegment(input.version || config.defaultVersion || '1.x', 'version'),
    locale: normalizeSegment(input.locale || config.defaultLocale || 'en', 'locale'),
    section,
    sectionTitle: String(input.sectionTitle || section).slice(0, 120),
    slug,
    view,
    route,
    canonicalUrl: route,
    title: String(input.title || id).slice(0, 200),
    description: String(input.description || '').slice(0, 500),
    order: Number.isFinite(Number(input.order)) ? Number(input.order) : 0,
    keywords: freezeStrings(input.keywords, 64, 80),
    pageModules: freezeStrings(input.pageModules || ['docs'], 16, 256),
    regions: freezeStrings(input.regions || ['#layout-menu'], 16, 256),
    aliases: freezePaths(input.aliases),
    visible: input.visible !== false,
    sourcePath,
    contentHash: input.contentHash || null,
    lastModified: input.lastModified || null,
    sourceBytes: Number(input.sourceBytes || 0),
    previous: null,
    next: null,
    breadcrumbs: [],
  };
}

function breadcrumbsFor(page, config) {
  const home = { title: 'Documentation', href: `/docs/${page.version}` };
  const crumbs = [home];
  if (page.section !== 'overview') crumbs.push({ title: page.sectionTitle, href: `/docs/${page.version}/${page.section}` });
  if (page.slug !== 'index') crumbs.push({ title: page.title, href: page.route });
  return Object.freeze(crumbs.map(Object.freeze));
}

function publicLink(page) {
  return Object.freeze({ id: page.id, title: page.title, href: page.route });
}

function freezeStrings(value, maxItems, maxBytes) {
  const list = Array.isArray(value) ? value : String(value || '').split(',');
  return Object.freeze(Array.from(new Set(list.map((entry) => String(entry).trim()).filter(Boolean))).slice(0, maxItems).map((entry) => entry.slice(0, maxBytes)));
}

function freezePaths(value) {
  return Object.freeze((Array.isArray(value) ? value : []).slice(0, 32).map(normalizePathname));
}

export default DocsCatalog;
