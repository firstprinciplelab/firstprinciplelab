'use strict';

import ViewDefinition from './ViewDefinition.js';
import {
  deepFreeze,
  normalizeStringList,
} from './ViewDefinition.js';

export class ViewComposerDefinition
  extends ViewDefinition {
  static kind = 'composer';
  static views = Object.freeze([]);

  static async compose() {
    return {};
  }

  static describe() {
    const base = super.describe();

    return deepFreeze({
      ...base,
      views:
        normalizeStringList(
          this.views,
        ),
    });
  }
}

export default ViewComposerDefinition;
