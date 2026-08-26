'use strict';

import ViewDefinition from './ViewDefinition.js';
import {
  deepFreeze,
} from './ViewDefinition.js';

export class ViewMacroDefinition
  extends ViewDefinition {
  static kind = 'macro';
  static macros = Object.freeze({});

  static describe() {
    return deepFreeze({
      ...super.describe(),
      macros: {
        ...(this.macros || {}),
      },
    });
  }
}

export default ViewMacroDefinition;
