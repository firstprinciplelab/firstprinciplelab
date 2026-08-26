'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class CounterModule extends SdspaModuleDefinition {
  static id = "counter";
  static specifier = "/assets/js/sdspa/app/modules/counter.js";
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15_000;
  static owner = 'sdspa:page';
}
