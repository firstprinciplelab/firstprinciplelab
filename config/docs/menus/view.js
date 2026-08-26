'use strict';

// config/docs/menus/view.js

/** Compatibility entrypoint for the RawNode View documentation menus. */
export {
  createViewSidebar,
  createViewUniversalSidebar,
  createViewStudioSidebar,
  createViewOperationsSidebar,
  createViewIntegrationsSidebar,
  createViewTutorialsSidebar,
  createViewReferenceSidebar,
  createViewInternalsSidebar,
  getViewPage,
  getViewPagesByGroup,
  getViewPagesByBook,
  VIEW_SIDEBAR,
  VIEW_COMPLETE_SIDEBAR,
  VIEW_UNIVERSAL_SIDEBAR,
  VIEW_STUDIO_SIDEBAR,
  VIEW_OPERATIONS_SIDEBAR,
  VIEW_INTEGRATIONS_SIDEBAR,
  VIEW_TUTORIALS_SIDEBAR,
  VIEW_REFERENCE_SIDEBAR,
  VIEW_INTERNALS_SIDEBAR,
  VIEW_DOCS_BOOKS,
  VIEW_DOCS_GROUPS,
  VIEW_DOCS_PAGES,
  VIEW_SIDEBAR as default,
} from './view/index.js';

export * from './view/projections.js';
