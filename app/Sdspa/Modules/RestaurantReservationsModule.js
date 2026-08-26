'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class RestaurantReservationsModule extends SdspaModuleDefinition {
  static id = "restaurant-reservations";
  static specifier = "/assets/js/sdspa/app/modules/restaurant-reservations.js";
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15_000;
  static owner = 'sdspa:page';
}
