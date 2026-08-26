'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class RawnodeRedisModule extends SdspaModuleDefinition {
  static id = 'rawnode-redis';
  static specifier = '#sdspa-app/modules/rawnode-redis';
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15000;
  static owner = 'sdspa:page';
}
