'use strict';

import Discover from '#app/Sdspa/Pages/Discover.js';
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function registerDiscoverSdspaRoute(router) {
  return registerSdspaPage(router, Discover);
}
