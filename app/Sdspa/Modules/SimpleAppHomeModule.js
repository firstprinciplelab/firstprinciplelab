'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class SimpleAppHomeModule extends SdspaModuleDefinition {
  static id = 'simple-app-home';
  static specifier = '#sdspa-app/modules/simple-app-home';
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15000;
  static owner = 'sdspa:page';
}
