'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class AccountSettingsModule extends SdspaModuleDefinition {
  static id = 'account-settings';
  // static specifier = '#sdspa-app/modules/account-settings';
  static specifier =
  '/assets/js/sdspa/app/modules/account-settings.js';
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15000;
  static owner = 'sdspa:page';
}
