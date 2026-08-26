'use strict';

// config/docs/menus/live.js

/** Compatibility entrypoint for the RawNode Live documentation menus. */
export {
  createLiveSidebar,
  createLiveBrowserSidebar,
  createLivePagesSidebar,
  createLiveRealtimeSidebar,
  createLiveEnterpriseSidebar,
  createLiveStudioSidebar,
  createLiveOperationsSidebar,
  createLiveTutorialsSidebar,
  createLiveReferenceSidebar,
  createLiveInternalsSidebar,
  getLivePage,
  getLivePagesByGroup,
  getLivePagesByBook,
  LIVE_SIDEBAR,
  LIVE_COMPLETE_SIDEBAR,
  LIVE_BROWSER_SIDEBAR,
  LIVE_PAGES_SIDEBAR,
  LIVE_REALTIME_SIDEBAR,
  LIVE_ENTERPRISE_SIDEBAR,
  LIVE_STUDIO_SIDEBAR,
  LIVE_OPERATIONS_SIDEBAR,
  LIVE_TUTORIALS_SIDEBAR,
  LIVE_REFERENCE_SIDEBAR,
  LIVE_INTERNALS_SIDEBAR,
  LIVE_DOCS_BOOKS,
  LIVE_DOCS_GROUPS,
  LIVE_DOCS_PAGES,
  LIVE_SIDEBAR as default,
} from './live/index.js';

export * from './live/projections.js';
