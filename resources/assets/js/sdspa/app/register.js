'use strict';
export const SDSPA_APPLICATION_MODULES = Object.freeze({
  'documentation-index': () => import('#sdspa-app/modules/documentation-index'),
  'documentation-page': () => import('#sdspa-app/modules/documentation-page'),
  'documentation-search': () => import('#sdspa-app/modules/documentation-search'),
  'operations-dashboard': () => import('#sdspa-app/modules/operations-dashboard'),
  'workspace-project': () => import('#sdspa-app/modules/workspace-project'),
});
export default SDSPA_APPLICATION_MODULES;
