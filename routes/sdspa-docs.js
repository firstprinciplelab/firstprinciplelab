'use strict';

import { Router } from '#Router';

import {
  registerSdspaDocumentationRoutes,
} from '#app/Support/Docs/SdspaDocumentationRoutes.js';

/*
 * This route-entry module owns activation only.
 *
 * The pure registrar lives under app/Support/Docs so tests and build tooling
 * can inspect or execute it without resolving the Router facade before a
 * RawNode application context exists.
 */
registerSdspaDocumentationRoutes(
  Router,
);

export {
  registerSdspaDocumentationRoutes,
};

export default registerSdspaDocumentationRoutes;
