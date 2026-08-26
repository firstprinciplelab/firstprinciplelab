'use strict';

import ViewDefinition from './ViewDefinition.js';
import {
  cloneSafe,
  deepFreeze,
} from '../support/index.js';

export class ViewStoryDefinition
  extends ViewDefinition {
  static kind = 'story';
  static subject = null;
  static state = Object.freeze({});
  static expected = Object.freeze({});

  static describe() {
    const base = super.describe();

    if (!this.subject) {
      throw new TypeError(
        `View story [${base.id}] requires a subject.`,
      );
    }

    return deepFreeze({
      ...base,
      subject:
        String(this.subject),
      state:
        cloneSafe(
          this.state || {},
        ),
      expected:
        cloneSafe(
          this.expected || {},
        ),
    });
  }
}

export default ViewStoryDefinition;
