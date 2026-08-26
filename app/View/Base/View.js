'use strict';

import {
  ViewDefinition,
} from '#view/studio/index.js';

export default class View
  extends ViewDefinition {
  static version = '1.0.0';

  static cache =
    Object.freeze({
      enabled: true,
      ttlMs: 0,
      private: false,
    });

  static security =
    Object.freeze({
      sameOrigin: true,
      trustedHtmlOnly: true,
      allowRaw: false,
      allowInlineScripts: false,
    });
}
