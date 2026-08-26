'use strict';

import {
  cloneSafe,
  deepFreeze,
} from '../support/index.js';

export class ViewStudioScenario {
  constructor(input = {}) {
    this.id =
      String(
        input.id || 'scenario',
      );

    this.subject =
      input.subject == null
        ? null
        : String(input.subject);

    this.state =
      deepFreeze(
        cloneSafe(
          input.state || {},
        ),
      );

    this.expected =
      deepFreeze(
        cloneSafe(
          input.expected || {},
        ),
      );

    Object.freeze(this);
  }
}

export default ViewStudioScenario;
