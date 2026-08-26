'use strict';

import Restaurants from '#app/Sdspa/Pages/Restaurants.js';
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function registerRestaurantsSdspaRoute(router) {
  return registerSdspaPage(router, Restaurants);
}
