'use strict';

import ViewHelperDefinition
  from './ViewHelperDefinition.js';

export class ViewFilterDefinition
  extends ViewHelperDefinition {
  static kind = 'filter';
}

export default ViewFilterDefinition;
