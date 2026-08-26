'use strict';

import {
  ViewStoryDefinition,
} from '#view/studio/index.js';

export default class AlertDefaultStory
  extends ViewStoryDefinition {
  static id =
    'alert:default';

  static subject =
    'alert';

  static state =
    Object.freeze({
      type: 'info',
      title: 'RawNode',
      slot: 'View Studio is ready.',
    });

  static expected =
    Object.freeze({
      status: 200,
      contains: 'RawNode',
    });
}
