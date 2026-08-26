'use strict';

import ViewDefinition from './ViewDefinition.js';
import {
  deepFreeze,
  normalizeStringList,
} from './ViewDefinition.js';

export class UniversalViewDefinition
  extends ViewDefinition {
  static kind = 'universal-view';
  static islands = Object.freeze([]);
  static companions = Object.freeze([]);
  static capabilities = Object.freeze([]);
  static publicState = Object.freeze({});

  static describe() {
    const base = super.describe();

    return deepFreeze({
      ...base,
      islands:
        normalizeStringList(
          this.islands,
        ),
      companions:
        normalizeStringList(
          this.companions,
        ),
      capabilities:
        normalizeStringList(
          this.capabilities,
        ),
      publicStateKeys:
        Object.keys(
          this.publicState || {},
        ).sort(),
    });
  }
}

export default UniversalViewDefinition;
