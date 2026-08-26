'use strict';

// RawNode Live official documentation routes.
//
// This is an SDSPA documentation application:
// - HTTP/Router owns the request;
// - OfficialDocsController + RawNode View render Markdown;
// - RawNode SDSPA owns browser navigation and page-module lifecycle;
// - RawNode Live is only the documented product (or an optional embedded demo).

import { Router } from '#Router';
import LiveDocsController from '../app/Http/Controllers/Docs/LiveDocsController.js';
import { createLiveRouteRecords } from '../config/docs/menus/live/projections.js';

const INTERACTIVE_NAME = 'docs.live.interactive-example';

export function registerLiveDocumentationRoutes(router = Router, options = {}) {
  const version = String(options.version || '1.x');
  const records = createLiveRouteRecords({ version });
  const registeredPaths = new Set();

  for (const record of records) {
    router
      .get(record.path, [LiveDocsController, 'show'])
      .name(record.name);
    registeredPaths.add(record.path);
  }

  // The interactive chapter remains an ordinary Markdown/docs route. Any Live
  // widgets inside the chapter are isolated examples; the page itself is not a
  // server component and does not depend on the full-page Live routing or rendering path.
  const interactivePath = `/docs/${version}/live/interactive-example`;
  if (!registeredPaths.has(interactivePath)) {
    router
      .get(interactivePath, [LiveDocsController, 'show'])
      .name(version === '1.x' ? INTERACTIVE_NAME : `docs.${version}.live.interactive-example`);
  }

  return router;
}

// The application imports this file before its generic documentation routes.
// ESM module caching guarantees one registration pass per process.
registerLiveDocumentationRoutes(Router);

export default registerLiveDocumentationRoutes;
