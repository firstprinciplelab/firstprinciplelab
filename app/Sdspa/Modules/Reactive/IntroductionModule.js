'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class ReactiveIntroductionModule extends SdspaModuleDefinition {
  static id = "reactive.introduction";
  static specifier = "/assets/js/sdspa/app/modules/reactive/introduction.js";
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15_000;
  static owner = 'sdspa:page';
}
