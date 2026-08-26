'use strict';

import { SdspaPageDefinition } from '#sdspa';

export default class SettingsPage extends SdspaPageDefinition {
  static id = 'support.settings';
  static application = 'support';
  static path = '/support/settings';
  static routeName = 'support.settings';
  static view = 'sdspa.pages.support.settings';
  static title = 'Support Settings';
  static authorize = 'support.settings.manage';
  static cache = { enabled: false };
}
