'use strict';

import ViewDefinition from './ViewDefinition.js';
import {
  deepFreeze,
  normalizeStringList,
} from './ViewDefinition.js';

export class ViewIslandDefinition
  extends ViewDefinition {
  static kind = 'island';
  static module = null;
  static exportName = 'mount';
  static dependencies = Object.freeze([]);
  static required = false;

  static describe() {
    const base = super.describe();

    if (!this.module) {
      throw new TypeError(
        `View island [${base.id}] requires a module.`,
      );
    }

    return deepFreeze({
      ...base,
      module:
        String(this.module),
      exportName:
        String(
          this.exportName || 'mount',
        ),
      islandDependencies:
        normalizeStringList(
          this.dependencies,
        ),
      required:
        this.required === true,
    });
  }
}

export default ViewIslandDefinition;
