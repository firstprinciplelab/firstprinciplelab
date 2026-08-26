'use strict';

import ViewDefinition from './ViewDefinition.js';
import {
  deepFreeze,
  normalizeStringList,
} from './ViewDefinition.js';

export class ViewCreatorDefinition
  extends ViewDefinition {
  static kind = 'creator';
  static views = Object.freeze([]);

  static async create() {
    return {};
  }

  static describe() {
    return deepFreeze({
      ...super.describe(),
      views:
        normalizeStringList(
          this.views,
        ),
    });
  }
}

export default ViewCreatorDefinition;
