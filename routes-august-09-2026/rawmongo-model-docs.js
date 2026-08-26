'use strict';

// routes/rawmongo-model-docs.js

import ModelController
  from '#controllers/Docs/RawMongo/ModelController.js';

import {
  RAWMONGO_MODEL_PAGES,
} from '../config/docs/menus/rawmongo/model/catalog.js';

import {
  DOCS_ROUTE_META,
} from '#app/Support/Sdspa/DocsShell.js';

function clean(value) {
  return String(value ?? '').trim();
}

/**
 * Register every canonical RawMongo Model documentation route.
 *
 * The catalogue is authoritative for URLs, controller methods, route names,
 * Markdown views, ordering, and previous/next sequencing.
 */
export function registerRawMongoModelDocsRoutes(Router, options = {}) {
  if (!Router?.get) {
    throw new TypeError('A RawNode Router instance is required.');
  }

  const version = clean(
    options.version || process.env.DOCS_VERSION || '1.x',
  ) || '1.x';

  const basePath = clean(
    options.basePath || `/docs/${version}/rawmongo/model`,
  ).replace(/\/+$/, '');

  const routeNamePrefix = clean(
    options.routeNamePrefix || 'docs.rawmongo.model',
  );

  let registered = 0;

  for (const page of RAWMONGO_MODEL_PAGES) {
    if (typeof ModelController.prototype[page.method] !== 'function') {
      throw new Error(
        `ModelController is missing method '${page.method}' for page '${page.slug}'.`,
      );
    }

    const path = page.path
      ? `${basePath}/${page.path}`
      : basePath;

    const route = Router
      .get(path, [ModelController, page.method])
      .name(`${routeNamePrefix}.${page.routeName}`);

    route?.meta?.({
      ...DOCS_ROUTE_META,
      docsContext: 'rawmongo.model',
      docsContextId: 'rawmongo-model',
      docsModule: 'rawmongo',
      docsSubmodule: 'model',
      docsPage: page.id,
      docsView: page.view,
    });

    registered += 1;
  }

  if (
    options.expectedCount != null
    && registered !== Number(options.expectedCount)
  ) {
    throw new Error(
      `Expected ${options.expectedCount} RawMongo Model routes, registered ${registered}.`,
    );
  }

  return Router;
}

export default registerRawMongoModelDocsRoutes;
