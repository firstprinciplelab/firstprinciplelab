'use strict';

import RestaurantFavorites from '#app/Sdspa/Pages/RestaurantFavorites.js';
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function registerRestaurantFavoritesSdspaRoute(router) {
  return registerSdspaPage(router, RestaurantFavorites);
}
