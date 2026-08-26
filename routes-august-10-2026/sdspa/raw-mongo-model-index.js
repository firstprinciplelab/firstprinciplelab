'use strict';

import RawMongoModelIndex from '#app/Sdspa/Pages/RawMongoModelIndex.js';
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function registerRawMongoModelIndexSdspaRoute(router) {
  return registerSdspaPage(router, RawMongoModelIndex);
}
