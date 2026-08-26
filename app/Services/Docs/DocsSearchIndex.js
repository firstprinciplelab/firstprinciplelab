'use strict';

import { escapeHtml } from './DocsSecurity.js';

export class DocsSearchIndex {
  constructor(catalog, options = {}) {
    this.catalog = catalog;
    this.maxQueryBytes = bounded(options.maxQueryBytes, 256, 8, 4096);
    this.maxResults = bounded(options.maxResults, 20, 1, 100);
    this.maxEntries = bounded(options.maxIndexEntries, 10_000, 1, 100_000);
    this.entries = [];
    this.rebuild();
  }

  rebuild() {
    this.entries = this.catalog.list().slice(0, this.maxEntries).map((page) => Object.freeze({
      id: page.id,
      title: page.title,
      description: page.description,
      href: page.route,
      section: page.sectionTitle,
      keywords: page.keywords,
      haystack: normalize(`${page.title} ${page.description} ${page.sectionTitle} ${page.keywords.join(' ')}`),
    }));
    return this;
  }

  search(query, options = {}) {
    const raw = String(query || '').trim();
    if (Buffer.byteLength(raw, 'utf8') > this.maxQueryBytes) {
      const error = new RangeError('Documentation search query is too large.');
      error.code = 'DOCS_SEARCH_QUERY_TOO_LARGE';
      throw error;
    }
    const normalized = normalize(raw);
    const limit = bounded(options.limit, this.maxResults, 1, this.maxResults);
    if (!normalized) return [];
    const terms = normalized.split(/\s+/).filter(Boolean).slice(0, 16);
    const results = [];
    for (const entry of this.entries) {
      let score = 0;
      const title = normalize(entry.title);
      for (const term of terms) {
        if (title === term) score += 100;
        else if (title.startsWith(term)) score += 50;
        else if (title.includes(term)) score += 25;
        if (entry.haystack.includes(term)) score += 8;
      }
      if (score > 0) results.push({ ...entry, score });
    }
    return results.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, limit).map((entry) => Object.freeze({
      id: entry.id,
      title: entry.title,
      description: entry.description,
      href: entry.href,
      section: entry.section,
      score: entry.score,
    }));
  }

  renderResults(results = []) {
    if (!results.length) return '<p class="text-body-secondary mb-0">No matching documentation pages.</p>';
    return `<ul class="list-group list-group-flush">${results.map((entry) => `<li class="list-group-item px-0"><a class="fw-semibold" href="${escapeHtml(entry.href)}" data-rn-sdspa>${escapeHtml(entry.title)}</a><p class="small text-body-secondary mb-0">${escapeHtml(entry.description)}</p></li>`).join('')}</ul>`;
  }
}

function normalize(value) {
  return String(value || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9._-]+/g, ' ').trim();
}

function bounded(value, fallback, min, max) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback;
}

export default DocsSearchIndex;
