'use strict';

// config/docs/menus/rawmongo.js
/**
 * Compatibility shim.
 *
 * Historically this path default-exported the framework/home menu. Preserve
 * that contract for existing imports. New RawMongo code should import from
 * `./rawmongo/index.js`, whose complete public surface is re-exported here.
 */
export {
  createHomeSidebar,
  HOME_SIDEBAR,
  HOME_SIDEBAR as default,
} from './home.js';

export * from './rawmongo/index.js';
export * from './rawmongo/catalog.js';
export * from './rawmongo/layouts.js';
export * from './rawmongo/projections.js';
export * from './rawmongo/registry.js';
