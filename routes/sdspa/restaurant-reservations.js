'use strict';

import RestaurantReservations from '#app/Sdspa/Pages/RestaurantReservations.js';
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function registerRestaurantReservationsSdspaRoute(router) {
  return registerSdspaPage(router, RestaurantReservations);
}
