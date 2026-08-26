'use strict';

import ViewDefinition from './ViewDefinition.js';
import {
  deepFreeze,
} from './ViewDefinition.js';

export class ViewNamespaceDefinition
  extends ViewDefinition {
  static kind = 'namespace';
  static name = null;
  static root = null;

  static describe() {
    const base = super.describe();

    if (!this.root) {
      throw new TypeError(
        `View namespace [${base.id}] requires a root.`,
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
    });
  }
}

export default ViewNamespaceDefinition;
