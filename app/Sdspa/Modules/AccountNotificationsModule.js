'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class AccountNotificationsModule extends SdspaModuleDefinition {
  static id = 'account-notifications';
  static specifier = '#sdspa-app/modules/account-notifications';
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15000;
  static owner = 'sdspa:page';
}
