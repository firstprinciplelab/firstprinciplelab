'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class ForumModule extends SdspaModuleDefinition {
  static id = 'forum';
  static specifier = '#sdspa-app/modules/forum';
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15000;
  static owner = 'sdspa:page';
}
