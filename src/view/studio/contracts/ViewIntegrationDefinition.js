'use strict';

import ViewDefinition from './ViewDefinition.js';
import {
  deepFreeze,
  normalizeStringList,
} from './ViewDefinition.js';

export class ViewIntegrationDefinition
  extends ViewDefinition {
  static kind = 'integration';
  static module = null;
  static bindings = Object.freeze([]);
  static capabilities = Object.freeze([]);

  static async probe() {
    return {
      available: false,
    };
  }

  static describe() {
    const base = super.describe();

    return deepFreeze({
      ...base,
      module:
        this.module == null
          ? null
          : String(this.module),
      bindings:
        normalizeStringList(
          this.bindings,
        ),
      capabilities:
        normalizeStringList(
          this.capabilities,
        ),
    });
  }
}

export default ViewIntegrationDefinition;
