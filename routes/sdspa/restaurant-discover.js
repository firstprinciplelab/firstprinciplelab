'use strict';

import RestaurantDiscover from '#app/Sdspa/Pages/RestaurantDiscover.js';
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function registerRestaurantDiscoverSdspaRoute(router) {
  return registerSdspaPage(router, RestaurantDiscover);
}
