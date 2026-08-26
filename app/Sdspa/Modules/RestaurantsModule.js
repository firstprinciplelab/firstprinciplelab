'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class RestaurantsModule extends SdspaModuleDefinition {
  static id = "restaurants";
  static specifier = "/assets/js/sdspa/app/modules/restaurants.js";
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15_000;
  static owner = 'sdspa:page';
}
