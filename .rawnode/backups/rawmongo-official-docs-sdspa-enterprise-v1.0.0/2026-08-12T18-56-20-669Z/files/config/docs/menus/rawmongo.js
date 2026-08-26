'use strict';

// config/docs/menus/rawmongo.js
/**
 * Compatibility shim.
 *
 * Historically this path accidentally duplicated the framework/home menu.
 * Preserve those exports for existing imports, while exposing the correctly
 * named RawMongo menu exports additively. New code should import from
 * `./rawmongo/index.js`.
 */
export {
  createHomeSidebar,
  HOME_SIDEBAR,
  HOME_SIDEBAR as default,
} from './home.js';

export {
  createRawMongoSidebar,
  getRawMongoSubmodule,
  RAWMONGO_SIDEBAR,
} from './rawmongo/index.js';
