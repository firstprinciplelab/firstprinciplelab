'use strict';

import ViewDefinition from './ViewDefinition.js';
import {
  deepFreeze,
  normalizeStringList,
} from './ViewDefinition.js';

export class ViewLayoutDefinition
  extends ViewDefinition {
  static kind = 'layout';
  static target = '#rn-layout';
  static pageTarget = '#app';
  static regions = Object.freeze([]);
  static compatibilityKey = null;

  static describe() {
    const base = super.describe();

    const target =
      String(
        this.target || '#rn-layout',
      );

    const pageTarget =
      String(
        this.pageTarget || '#app',
      );

    if (target === pageTarget) {
      throw new TypeError(
        `View layout [${base.id}] target and pageTarget must differ.`,
      );
    }

    return deepFreeze({
      ...base,
      target,
      pageTarget,
      regions:
        normalizeStringList(
          this.regions,
        ),
      compatibilityKey:
        String(
          this.compatibilityKey
          || `${base.id}:${base.version}`,
        ),
    });
  }
}

export default ViewLayoutDefinition;
