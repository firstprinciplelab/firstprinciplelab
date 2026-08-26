'use strict';

import {
  ViewThemeDefinition,
} from '#view/studio/index.js';

export default class ApplicationTheme
  extends ViewThemeDefinition {
  static id =
    'application';

  static name =
    'application';

  static root =
    'resources/views/themes/application';

  static variables =
    Object.freeze({
      scheme: 'auto',
    });
}
