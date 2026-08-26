'use strict';

import RawMongoAdminIndex from '#app/Sdspa/Pages/RawMongoAdminIndex.js';
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function registerRawMongoAdminIndexSdspaRoute(router) {
  return registerSdspaPage(router, RawMongoAdminIndex);
}
