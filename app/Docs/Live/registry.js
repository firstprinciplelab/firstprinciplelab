'use strict';
import { LIVE_DOCS_BOOKS, LIVE_DOCS_GROUPS, LIVE_DOCS_PAGES, liveDocsPage } from './catalog.js';

export class LiveDocsRegistry {
  constructor() {
    this.books = new Map(LIVE_DOCS_BOOKS.map((entry) => [entry.key, entry]));
    this.groups = new Map(LIVE_DOCS_GROUPS.map((entry) => [entry.key, entry]));
    this.pages = new Map(LIVE_DOCS_PAGES.map((entry) => [entry.id, entry]));
  }
  page(value) { return liveDocsPage(value); }
  book(value) { return this.books.get(String(value)) || null; }
  group(value) { return this.groups.get(String(value)) || null; }
  pagesForBook(value) { return LIVE_DOCS_PAGES.filter((page) => page.book === String(value)); }
  pagesForGroup(value) { return LIVE_DOCS_PAGES.filter((page) => page.group === String(value)); }
  snapshot() { return Object.freeze({ books: this.books.size, groups: this.groups.size, pages: this.pages.size }); }
}
export const liveDocsRegistry = new LiveDocsRegistry();
export default liveDocsRegistry;
