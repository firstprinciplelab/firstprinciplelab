'use strict';

import ViewDefinition from './ViewDefinition.js';
import {
  deepFreeze,
} from './ViewDefinition.js';

export class ViewDirectiveDefinition
  extends ViewDefinition {
  static kind = 'directive';
  static name = null;
  static modes = Object.freeze([
    'ssr',
    'dom',
  ]);

  static compile() {
    throw new Error(
      `${this.name}.compile() is not implemented.`,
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
      modes:
        Object.freeze([
          ...new Set(
            (this.modes || [])
              .map(String),
          ),
        ]),
    });
  }
}

export default ViewDirectiveDefinition;
