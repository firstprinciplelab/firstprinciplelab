'use strict';

import { SdspaShellDefinition } from '#sdspa';

export default class SupportShell extends SdspaShellDefinition {
  static id = 'support';
  static view = 'layouts.support';
  static target = '#rn-support-layout';
  static pageTarget = '#app';
  static version = '1';
  static compatibilityKey = 'rawnode.support:v1';
  static buildId = process.env.APP_BUILD_ID || 'support-development';

  static defaults = {
    transition: { name: 'fade' },
    focus: { restore: true, target: '#app', announce: true },
    scroll: { restore: true, topOnNavigate: true, anchor: true },
  };
}
