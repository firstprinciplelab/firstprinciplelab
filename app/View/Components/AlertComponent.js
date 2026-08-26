'use strict';

import {
  ViewComponentDefinition,
} from '#view/studio/index.js';

export default class AlertComponent
  extends ViewComponentDefinition {
  static id =
    'alert';

  static view =
    'components.alert';

  static tagName =
    'rn-alert';

  static props =
    Object.freeze({
      type:
        Object.freeze({
          type: 'string',
          required: false,
          maxBytes: 32,
          default: 'info',
        }),

      title:
        Object.freeze({
          type: 'string',
          required: false,
          maxBytes: 256,
          default: '',
        }),
    });

  static slots =
    Object.freeze([
      'default',
    ]);
}
