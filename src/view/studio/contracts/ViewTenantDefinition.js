'use strict';

import ViewDefinition from './ViewDefinition.js';
import {
  deepFreeze,
} from './ViewDefinition.js';

export class ViewTenantDefinition
  extends ViewDefinition {
  static kind = 'tenant';
  static tenant = null;
  static root = null;
  static theme = null;

  static describe() {
    const base = super.describe();

    if (!this.tenant || !this.root) {
      throw new TypeError(
        `View tenant [${base.id}] requires tenant and root.`,
      );
    }

    return deepFreeze({
      ...base,
      tenant:
        String(this.tenant),
      root:
        String(this.root),
      theme:
        this.theme == null
          ? null
          : String(this.theme),
    });
  }
}

export default ViewTenantDefinition;
