'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class RawnodeReactiveHomeModule extends SdspaModuleDefinition {
  static id = 'rawnode-reactive-home';
  static specifier = '#sdspa-app/modules/rawnode-reactive-home';
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15000;
  static owner = 'sdspa:page';
}
