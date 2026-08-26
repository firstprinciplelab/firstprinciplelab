'use strict';

import RestaurantsDiscover from '#app/Sdspa/Pages/RestaurantsDiscover.js';
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function registerRestaurantsDiscoverSdspaRoute(router) {
  return registerSdspaPage(router, RestaurantsDiscover);
}
