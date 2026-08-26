'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class ReactiveQuickStartModule extends SdspaModuleDefinition {
  static id = "reactive.quick-start";
  static specifier = "/assets/js/sdspa/app/modules/reactive/quick-start.js";
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15_000;
  static owner = 'sdspa:page';
}
