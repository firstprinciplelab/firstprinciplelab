'use strict';

import ViewDefinition from './ViewDefinition.js';
import {
  deepFreeze,
} from './ViewDefinition.js';

export class ViewMarkdownExtensionDefinition
  extends ViewDefinition {
  static kind = 'markdown-extension';
  static name = null;
  static priority = 0;

  static extension() {
    throw new Error(
      `${this.name}.extension() is not implemented.`,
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
      priority:
        Number(this.priority) || 0,
    });
  }
}

export default ViewMarkdownExtensionDefinition;
