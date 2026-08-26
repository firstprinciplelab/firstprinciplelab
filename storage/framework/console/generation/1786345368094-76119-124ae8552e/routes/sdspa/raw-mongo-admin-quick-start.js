'use strict';

import RawMongoAdminQuickStart from '#app/Sdspa/Pages/RawMongoAdminQuickStart.js';
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function registerRawMongoAdminQuickStartSdspaRoute(router) {
  return registerSdspaPage(router, RawMongoAdminQuickStart);
}
