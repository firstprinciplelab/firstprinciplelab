'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class MyFirstPageModule extends SdspaModuleDefinition {
  static id = 'my-first-page';
  // static specifier = '#sdspa-app/modules/my-first-page';
  static specifier = '/assets/js/sdspa/app/modules/my-first-page.js';
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15000;
  static owner = 'sdspa:page';
}
