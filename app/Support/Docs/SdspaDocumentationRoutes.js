'use strict';

import SdspaDocsController
  from '#controllers/Docs/Sdspa/SdspaDocsController.js';

import {
  SDSPA_DOCS_PAGES,
} from '#app/Support/Docs/SdspaDocumentationContext.js';

import {
  DOCS_ROUTE_META,
} from '#app/Support/Sdspa/DocsShell.js';

/**
 * Compile every canonical RawNode SDSPA documentation route onto the supplied Router.
 *
 * This module is deliberately facade-independent and safe to import from tests,
 * build tools, manifests, and application bootstrappers. The installed catalogue
 * remains authoritative for URL, route
 * name, controller method, View identity, Markdown source, ordering, sidebar,
 * and previous/next sequencing.
 */
export function registerSdspaDocumentationRoutes(
  router,
  options = {},
) {
  if (!router?.get) {
    throw new TypeError('A RawNode Router instance is required.');
  }

  const expectedCount = options.expectedCount == null
    ? SDSPA_DOCS_PAGES.length
    : Number(options.expectedCount);

  let registered = 0;

  for (const page of SDSPA_DOCS_PAGES) {
    if (typeof SdspaDocsController.prototype[page.method] !== 'function') {
      throw new Error(
        `SdspaDocsController is missing method '${page.method}' for '${page.id}'.`,
      );
    }

    const route = router
      .get(page.url, [SdspaDocsController, page.method])
      .name(page.routeNameFull);

    route?.meta?.({
      ...DOCS_ROUTE_META,
      docsFamily: 'sdspa',
      docsContext: page.contextKey,
      docsContextName: page.contextName,
      docsPage: page.id,
      docsView: page.view,
      docsSource: page.source,
      docsChapter: page.chapter ?? null,
    });

    registered += 1;
  }

  if (Number.isFinite(expectedCount) && registered !== expectedCount) {
    throw new Error(
      `Expected ${expectedCount} SDSPA documentation routes, registered ${registered}.`,
    );
  }

  return router;
}

export default registerSdspaDocumentationRoutes;
