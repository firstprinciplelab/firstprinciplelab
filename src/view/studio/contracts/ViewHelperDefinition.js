'use strict';

import ViewDefinition from './ViewDefinition.js';
import {
  deepFreeze,
} from './ViewDefinition.js';

export class ViewHelperDefinition
  extends ViewDefinition {
  static kind = 'helper';
  static name = null;
  static pure = true;
  static async = false;

  static handle() {
    throw new Error(
      `${this.name}.handle() is not implemented.`,
    );
  }

  static describe() {
    const base = super.describe();

    return deepFreeze({
      ...base,
      name:
        String(
          this.name || base.id,
        ),
      pure:
        this.pure !== false,
      async:
        this.async === true,
    });
  }
}

export default ViewHelperDefinition;
