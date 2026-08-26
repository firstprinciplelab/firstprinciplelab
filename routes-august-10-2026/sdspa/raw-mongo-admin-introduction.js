'use strict';

import RawMongoAdminIntroduction from '#app/Sdspa/Pages/RawMongoAdminIntroduction.js';
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function registerRawMongoAdminIntroductionSdspaRoute(router) {
  return registerSdspaPage(router, RawMongoAdminIntroduction);
}
