'use strict';

// config/docs/menus/sdspa.js

/**
 * Compatibility entrypoint for the RawNode SDSPA documentation menus.
 * New code may import directly from ./sdspa/index.js.
 */
export {
  createSdspaSidebar,
  createSdspaCookbookSidebar,
  createSdspaTroubleshootingSidebar,
  createSdspaApiSidebar,
  getSdspaPage,
  getSdspaCompanionPage,
  SDSPA_SIDEBAR,
  SDSPA_COMPLETE_SIDEBAR,
  SDSPA_COOKBOOK_SIDEBAR,
  SDSPA_TROUBLESHOOTING_SIDEBAR,
  SDSPA_API_SIDEBAR,
  SDSPA_HANDBOOK_GROUPS,
  SDSPA_HANDBOOK_PAGES,
  SDSPA_COMPANION_GROUPS,
  SDSPA_COMPANION_PAGES,
  SDSPA_SIDEBAR as default,
} from './sdspa/index.js';
