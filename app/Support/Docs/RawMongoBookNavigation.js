'use strict';

/**
 * Complete RawMongo documentation navigation.
 *
 * This module intentionally lives outside config/. The complete 829-page tree
 * is runtime documentation data, not application configuration. Keeping it
 * here preserves RawNode Config's compiled-key boundary while allowing the
 * View/SDSPA documentation shell to render every book, section, and page.
 */

import {
  createDocsMenuBuilder,
  finalizeDocsMenu,
  normalizeBasePath,
} from '../../../config/docs/menus/menu-utils.js';
import {
  RAWMONGO_DOCS_BOOKS,
  RAWMONGO_DOCS_GROUPS,
  RAWMONGO_DOCS_PAGES,
  validateRawMongoDocsCatalog,
} from '../../../config/docs/menus/rawmongo/catalog.js';

export const RAWMONGO_CANONICAL_BOOK_ORDER = Object.freeze([
  'start',
  'tutorial',
  'concepts',
  'bson',
  'driver',
  'reliability',
  'orm',
  'enterprise',
  'schema',
  'studio',
  'integrations',
  'production',
  'cookbook',
  'applications',
  'internals',
  'reference',
]);

function clean(value) {
  return String(value ?? '').trim();
}

function numericOrder(value, fallback = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function compareOrdered(left, right) {
  return numericOrder(left?.order) - numericOrder(right?.order)
    || numericOrder(left?.chapter) - numericOrder(right?.chapter)
    || clean(left?.label || left?.title || left?.id)
      .localeCompare(clean(right?.label || right?.title || right?.id));
}

function routePath(page, basePath) {
  const suffix = clean(page?.path).replace(/^\/+|\/+$/g, '');
  return suffix ? `${basePath}/${suffix}` : basePath;
}

function fail(condition, message, code, details = {}) {
  if (condition) return;
  const error = new Error(message);
  error.code = code;
  error.details = details;
  throw error;
}

function orderedBooks() {
  const books = [...RAWMONGO_DOCS_BOOKS].sort(compareOrdered);
  const keys = books.map((book) => book.key);

  fail(
    keys.length === RAWMONGO_CANONICAL_BOOK_ORDER.length
      && keys.every((key, index) => key === RAWMONGO_CANONICAL_BOOK_ORDER[index]),
    'RawMongo documentation books are not in their canonical order.',
    'RAWMONGO_DOCS_BOOK_ORDER_INVALID',
    { expected: RAWMONGO_CANONICAL_BOOK_ORDER, actual: keys },
  );

  return books;
}

function groupsForBook(bookKey) {
  return RAWMONGO_DOCS_GROUPS
    .filter((group) => group.book === bookKey)
    .sort(compareOrdered);
}

function pagesForGroup(bookKey, groupKey) {
  return RAWMONGO_DOCS_PAGES
    .filter((page) => page.book === bookKey && page.group === groupKey)
    .sort(compareOrdered);
}

function pageNode(link, page, basePath) {
  return Object.freeze({
    ...link(`${page.id}-navigation`, page.label, routePath(page, basePath), {
      className: 'rawmongo-book-page-link',
      matchDescendants: false,
    }),
    pageId: page.id,
  });
}

function sectionNode(section, book, link, group, basePath) {
  const pages = pagesForGroup(book.key, section.key);

  fail(
    pages.length > 0,
    `RawMongo documentation section '${section.key}' has no pages.`,
    'RAWMONGO_DOCS_NAVIGATION_SECTION_EMPTY',
    { book: book.key, section: section.key },
  );

  return Object.freeze({
    ...group(`${section.id}-navigation`, section.label, {
      icon: section.icon,
      description: section.description,
      badge: String(pages.length),
      badgeTone: 'secondary',
      className: 'rawmongo-book-section-menu',
      matchDescendants: true,
      children: pages.map((page) => pageNode(link, page, basePath)),
    }),
    sectionKey: section.key,
  });
}

function bookNode(book, link, group, basePath) {
  const sections = groupsForBook(book.key);

  fail(
    sections.length > 0,
    `RawMongo documentation book '${book.key}' has no sections.`,
    'RAWMONGO_DOCS_NAVIGATION_BOOK_EMPTY',
    { book: book.key },
  );

  const pageCount = sections.reduce(
    (total, section) => total + pagesForGroup(book.key, section.key).length,
    0,
  );

  return Object.freeze({
    ...group(`${book.id}-navigation`, book.label, {
      icon: book.icon,
      description: book.description,
      badge: String(pageCount),
      badgeTone: book.key === 'production' ? 'danger' : 'primary',
      className: 'rawmongo-book-menu',
      matchDescendants: true,
      children: sections.map((section) => sectionNode(section, book, link, group, basePath)),
    }),
    bookKey: book.key,
  });
}

function collectNavigation(items, state = {
  books: [],
  sections: [],
  pages: [],
  hrefs: [],
}) {
  for (const item of items || []) {
    if (item?.bookKey && Array.isArray(item.children)) state.books.push(item.bookKey);
    if (item?.sectionKey && Array.isArray(item.children)) state.sections.push(item.sectionKey);
    if (item?.pageId) state.pages.push(item.pageId);
    if (item?.href && item.href !== '#') state.hrefs.push(item.href);
    if (Array.isArray(item?.children)) collectNavigation(item.children, state);
  }
  return state;
}

function validateCoverage(navigation, books) {
  const collected = collectNavigation(navigation);
  const expectedBooks = books.map((book) => book.key);
  const expectedSections = RAWMONGO_DOCS_GROUPS.map((section) => section.key);
  const expectedPages = RAWMONGO_DOCS_PAGES.map((page) => page.id);

  fail(
    collected.books.length === expectedBooks.length
      && collected.books.every((key, index) => key === expectedBooks[index]),
    'RawMongo navigation does not contain all books in canonical order.',
    'RAWMONGO_DOCS_NAVIGATION_BOOK_COVERAGE_INVALID',
    { expected: expectedBooks, actual: collected.books },
  );

  fail(
    collected.sections.length === expectedSections.length
      && new Set(collected.sections).size === expectedSections.length
      && expectedSections.every((key) => collected.sections.includes(key)),
    'RawMongo navigation does not contain every section exactly once.',
    'RAWMONGO_DOCS_NAVIGATION_SECTION_COVERAGE_INVALID',
    { expected: expectedSections.length, actual: collected.sections.length },
  );

  fail(
    collected.pages.length === expectedPages.length
      && new Set(collected.pages).size === expectedPages.length
      && expectedPages.every((id) => collected.pages.includes(id)),
    'RawMongo navigation does not contain every page exactly once.',
    'RAWMONGO_DOCS_NAVIGATION_PAGE_COVERAGE_INVALID',
    { expected: expectedPages.length, actual: collected.pages.length },
  );

  fail(
    new Set(collected.hrefs).size === collected.hrefs.length,
    'RawMongo navigation contains duplicate destinations.',
    'RAWMONGO_DOCS_NAVIGATION_HREF_DUPLICATE',
    { hrefs: collected.hrefs.length, unique: new Set(collected.hrefs).size },
  );
}

/**
 * Build Book → Section → Page navigation from the canonical catalog.
 * Ordering is always book.order, section.order, then page.order/chapter.
 */
export function buildRawMongoBookNavigation(options = {}) {
  validateRawMongoDocsCatalog();

  const version = clean(options.version || process.env.DOCS_VERSION || '1.x') || '1.x';
  const docsRoot = normalizeBasePath(
    options.docsRoot || process.env.DOCS_BASE_PATH || `/docs/${version}`,
  );
  const basePath = normalizeBasePath(options.basePath || `${docsRoot}/rawmongo`);
  const { header, divider, link, group } = createDocsMenuBuilder({ basePath });
  const books = orderedBooks();

  const navigation = [
    header(
      'rawmongo-complete-library-header',
      `RawMongo — ${books.length} Books · ${RAWMONGO_DOCS_GROUPS.length} Sections · ${RAWMONGO_DOCS_PAGES.length} Pages`,
    ),
    ...books.map((book) => bookNode(book, link, group, basePath)),
  ];

  if (options.includeFooter !== false) {
    navigation.push(
      divider('rawmongo-complete-library-footer-divider'),
      link('rawmongo-complete-library-framework', 'Back to RawNode Docs', docsRoot, {
        icon: 'tabler-arrow-left',
      }),
      link(
        'rawmongo-complete-library-github',
        'RawNode on GitHub',
        clean(
          options.githubUrl
          || process.env.DOCS_RAWMONGO_GITHUB_URL
          || 'https://github.com/rawnode',
        ),
        { icon: 'tabler-brand-github' },
      ),
    );
  }

  const result = finalizeDocsMenu(navigation, { maxDepth: 8 });
  validateCoverage(result, books);
  return result;
}

export const RAWMONGO_BOOK_NAVIGATION = buildRawMongoBookNavigation();

export const RAWMONGO_BOOK_NAVIGATION_COUNTS = Object.freeze({
  books: RAWMONGO_DOCS_BOOKS.length,
  sections: RAWMONGO_DOCS_GROUPS.length,
  pages: RAWMONGO_DOCS_PAGES.length,
});

export default RAWMONGO_BOOK_NAVIGATION;
