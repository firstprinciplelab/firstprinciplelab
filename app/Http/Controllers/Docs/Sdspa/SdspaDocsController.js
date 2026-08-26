'use strict';

import {
  SDSPA_DOCUMENTATION,
  SDSPA_DOCS_PAGES,
} from '#app/Support/Docs/SdspaDocumentationContext.js';

/**
 * Catalogue-backed controller for the complete RawNode SDSPA documentation.
 *
 * Methods are installed from the validated catalogue at module evaluation time
 * so route registration can fail fast when the catalogue and controller drift.
 */
export default class SdspaDocsController {
  async render(req, res, page) {
    return await SDSPA_DOCUMENTATION.render(req, res, page);
  }
}

for (const page of SDSPA_DOCS_PAGES) {
  if (Object.prototype.hasOwnProperty.call(
    SdspaDocsController.prototype,
    page.method,
  )) {
    throw new Error(
      `Duplicate SDSPA documentation controller method '${page.method}'.`,
    );
  }

  Object.defineProperty(
    SdspaDocsController.prototype,
    page.method,
    {
      configurable: false,
      enumerable: false,
      writable: false,
      value: async function renderSdspaDocumentationPage(req, res) {
        return await this.render(req, res, page);
      },
    },
  );
}
