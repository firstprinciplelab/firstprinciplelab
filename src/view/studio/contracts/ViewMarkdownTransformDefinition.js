'use strict';

import ViewDefinition from './ViewDefinition.js';
import {
  deepFreeze,
} from './ViewDefinition.js';

export class ViewMarkdownTransformDefinition
  extends ViewDefinition {
  static kind = 'markdown-transform';
  static name = null;
  static priority = 0;

  static async transform(
    document,
  ) {
    return document;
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

export default ViewMarkdownTransformDefinition;
