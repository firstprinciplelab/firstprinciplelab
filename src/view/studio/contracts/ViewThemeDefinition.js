'use strict';

import ViewDefinition from './ViewDefinition.js';
import {
  deepFreeze,
} from './ViewDefinition.js';

export class ViewThemeDefinition
  extends ViewDefinition {
  static kind = 'theme';
  static name = null;
  static root = null;
  static extends = null;
  static variables = Object.freeze({});

  static describe() {
    const base = super.describe();

    if (!this.root) {
      throw new TypeError(
        `View theme [${base.id}] requires a root.`,
      );
    }

    return deepFreeze({
      ...base,
      name:
        String(
          this.name || base.id,
        ),
      root:
        String(this.root),
      extends:
        this.extends == null
          ? null
          : String(this.extends),
      themeVariables: {
        ...(this.variables || {}),
      },
    });
  }
}

export default ViewThemeDefinition;
