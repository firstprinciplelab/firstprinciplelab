'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class RawMongoAdminIntroductionModule extends SdspaModuleDefinition {
  static id = "raw-mongo-admin-introduction";
  static specifier = "/assets/js/sdspa/app/modules/raw-mongo-admin-introduction.js";
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15_000;
  static owner = 'sdspa:page';
}
