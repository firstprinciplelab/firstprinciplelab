'use strict';

import ViewDefinition from './ViewDefinition.js';

export class ViewPartialDefinition
  extends ViewDefinition {
  static kind = 'partial';
}

export default ViewPartialDefinition;
