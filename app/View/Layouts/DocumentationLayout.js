'use strict';

import {
  ViewLayoutDefinition,
} from '#view/studio/index.js';

export default class DocumentationLayout
  extends ViewLayoutDefinition {
  static id =
    'documentation';

  static version =
    '1.0.0';

  static view =
    'layouts.documentation';

  static target =
    '#rn-layout';

  static pageTarget =
    '#app';

  static regions =
    Object.freeze([
      'documentation-sidebar',
      'application-navigation',
      'notification-region',
    ]);

  static compatibilityKey =
    'documentation:v1';

  static assets =
    Object.freeze([
      'documentation-style',
    ]);
}
