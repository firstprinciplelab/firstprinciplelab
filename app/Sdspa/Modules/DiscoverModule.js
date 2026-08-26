'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class DiscoverModule extends SdspaModuleDefinition {
  static id = "discover";
  static specifier = "/assets/js/sdspa/app/modules/discover.js";
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15_000;
  static owner = 'sdspa:page';
}
