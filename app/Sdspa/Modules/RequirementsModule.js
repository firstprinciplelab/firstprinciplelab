'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class RequirementsModule extends SdspaModuleDefinition {
  static id = "requirements";
  static specifier = "/assets/js/sdspa/app/modules/requirements.js";
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15_000;
  static owner = 'sdspa:page';
}
