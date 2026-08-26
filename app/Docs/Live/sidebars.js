'use strict';
import { createDocsMenuBuilder, finalizeDocsMenu, normalizeBasePath } from '../../../config/docs/menus/menu-utils.js';
import { LIVE_DOCS_BOOKS, LIVE_DOCS_GROUPS, LIVE_DOCS_PAGES, validateLiveDocsCatalog } from './catalog.js';

function clean(value) { return String(value ?? '').trim(); }
function pageHref(page, basePath) { return page.path ? `${basePath}/${page.path}` : basePath; }
function pageLink(link, page, basePath) {
  return { ...link(page.id, page.label, pageHref(page, basePath), { icon: page.icon, description: page.description, keywords: page.keywords }), pageId: page.id, book: page.book, group: page.group, contentStatus: page.contentStatus };
}

export function createLiveCompleteSidebar(options = {}) {
  validateLiveDocsCatalog();
  const version = clean(options.version || process.env.DOCS_VERSION || '1.x') || '1.x';
  const docsRoot = normalizeBasePath(options.docsRoot || process.env.DOCS_BASE_PATH || `/docs/${version}`);
  const basePath = normalizeBasePath(options.basePath || `${docsRoot}/live`);
  const { header, divider, link, group } = createDocsMenuBuilder({ basePath });
  const menu = [];
  for (const book of LIVE_DOCS_BOOKS) {
    const rendered = [];
    for (const metadata of LIVE_DOCS_GROUPS.filter((entry) => entry.book === book.key).sort((a,b)=>a.order-b.order)) {
      const children = LIVE_DOCS_PAGES.filter((page) => page.group === metadata.key).sort((a,b)=>a.order-b.order).map((page) => pageLink(link, page, basePath));
      if (children.length) rendered.push(group(metadata.id, metadata.label, { icon: metadata.icon, description: metadata.description, children }));
    }
    if (rendered.length) { menu.push(header(book.id, book.label)); menu.push(...rendered); }
  }
  menu.push(divider('live-complete-divider'), link('live-framework', 'Back to RawNode Docs', docsRoot, { icon:'tabler-arrow-left' }));
  return finalizeDocsMenu(menu, { maxDepth: 8 });
}

export function createLiveBookSidebar(bookKey, options = {}) {
  validateLiveDocsCatalog();
  const book = LIVE_DOCS_BOOKS.find((entry) => entry.key === String(bookKey));
  if (!book) throw new Error(`Unknown Live documentation book '${bookKey}'.`);
  const version = clean(options.version || process.env.DOCS_VERSION || '1.x') || '1.x';
  const docsRoot = normalizeBasePath(options.docsRoot || process.env.DOCS_BASE_PATH || `/docs/${version}`);
  const basePath = normalizeBasePath(options.basePath || `${docsRoot}/live`);
  const { header, divider, link, group } = createDocsMenuBuilder({ basePath });
  const menu = [header(book.id, book.label)];
  for (const metadata of LIVE_DOCS_GROUPS.filter((entry) => entry.book === book.key).sort((a,b)=>a.order-b.order)) {
    const children = LIVE_DOCS_PAGES.filter((page) => page.group === metadata.key).sort((a,b)=>a.order-b.order).map((page) => pageLink(link, page, basePath));
    if (children.length) menu.push(group(metadata.id, metadata.label, { icon: metadata.icon, description: metadata.description, children }));
  }
  menu.push(divider(`live-${book.key}-divider`), link(`live-${book.key}-framework`, 'Back to RawNode Docs', docsRoot, { icon:'tabler-arrow-left' }));
  return finalizeDocsMenu(menu, { maxDepth: 8 });
}

export const LIVE_COMPLETE_SIDEBAR = createLiveCompleteSidebar();
export const LIVE_BOOK_SIDEBARS = Object.freeze(Object.fromEntries(LIVE_DOCS_BOOKS.map((book) => [book.key, createLiveBookSidebar(book.key)])));
export default LIVE_COMPLETE_SIDEBAR;
