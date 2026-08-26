'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class RestaurantFavoritesModule extends SdspaModuleDefinition {
  static id = "restaurant-favorites";
  static specifier = "/assets/js/sdspa/app/modules/restaurant-favorites.js";
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15_000;
  static owner = 'sdspa:page';
}
