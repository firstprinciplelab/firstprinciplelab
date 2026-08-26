'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class RawMongoAdminQuickStartModule extends SdspaModuleDefinition {
  static id = "raw-mongo-admin-quick-start";
  static specifier = "/assets/js/sdspa/app/modules/raw-mongo-admin-quick-start.js";
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15_000;
  static owner = 'sdspa:page';
}
