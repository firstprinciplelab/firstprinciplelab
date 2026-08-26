'use strict';

import {
  ViewIslandDefinition,
} from '#view/studio/index.js';

export default class SearchIsland
  extends ViewIslandDefinition {
  static id =
    'search';

  static module =
    '#view-app/islands/search';

  static exportName =
    'mount';

  static required =
    false;
}
