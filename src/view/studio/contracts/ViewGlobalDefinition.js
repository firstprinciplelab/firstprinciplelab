'use strict';

import ViewDefinition from './ViewDefinition.js';
import {
  deepFreeze,
} from './ViewDefinition.js';

export class ViewGlobalDefinition
  extends ViewDefinition {
  static kind = 'global';
  static values = Object.freeze({});

  static async resolve() {
    return {
      ...(this.values || {}),
    };
  }

  static describe() {
    return deepFreeze({
      ...super.describe(),
      keys:
        Object.keys(
          this.values || {},
        ).sort(),
    });
  }
}

export default ViewGlobalDefinition;
