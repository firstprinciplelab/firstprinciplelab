'use strict';

// routes/rawmongo-admin-docs.js
import AdminController from '#controllers/Docs/RawMongo/AdminController.js';

import {
  RAWMONGO_ADMIN_PAGES,
} from '../config/docs/menus/rawmongo/admin/catalog.js';

function clean(value) {
  return String(value ?? '').trim();
}

/**
 * Register every canonical RawMongo Admin documentation route.
 *
 * Route visibility and menu visibility are intentionally separate concerns:
 * hidden navigation items may still have stable URLs. For the canonical Admin
 * context, callers should use includeLanding=true so all 23 catalog entries
 * have registered routes.
 */
export function registerRawMongoAdminDocsRoutes(Router, options = {}) {
  if (!Router?.get) {
    throw new TypeError('A RawNode Router instance is required.');
  }

  const version = clean(
    options.version || process.env.DOCS_VERSION || '1.x',
  ) || '1.x';

  const basePath = clean(
    options.basePath || `/docs/${version}/rawmongo/admin`,
  ).replace(/\/+$/, '');

  const includeLanding = options.includeLanding !== false;
  const routeNamePrefix = clean(
    options.routeNamePrefix || 'docs.rawmongo.admin',
  );

  let registered = 0;

  for (const page of RAWMONGO_ADMIN_PAGES) {
    if (page.slug === 'landing' && !includeLanding) continue;

    if (typeof AdminController.prototype[page.method] !== 'function') {
      throw new Error(
        `AdminController is missing method '${page.method}' for page '${page.slug}'.`,
      );
    }

    const path = page.path
      ? `${basePath}/${page.path}`
      : basePath;

    Router.get(path, [AdminController, page.method])
      .name(`${routeNamePrefix}.${page.routeName}`);

    registered += 1;
  }

  if (options.expectedCount != null && registered !== options.expectedCount) {
    throw new Error(
      `Expected ${options.expectedCount} RawMongo Admin routes, registered ${registered}.`,
    );
  }

  return Router;
}

export default registerRawMongoAdminDocsRoutes;