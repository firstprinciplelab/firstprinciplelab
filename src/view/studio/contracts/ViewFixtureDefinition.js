'use strict';

import ViewStoryDefinition
  from './ViewStoryDefinition.js';

export class ViewFixtureDefinition
  extends ViewStoryDefinition {
  static kind = 'fixture';
}

export default ViewFixtureDefinition;
