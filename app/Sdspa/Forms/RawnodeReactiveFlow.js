'use strict';

import { SdspaFormDefinition } from '#sdspa/studio/index.js';

export default class RawnodeReactiveFlow extends SdspaFormDefinition {
  static id = 'rawnode-reactive';
  static method = 'POST';
  static action = '/rawnode-reactive';
  static page = 'rawnode-reactive';
  static intercept = true;
  static multipart = false;
  static variables = {
    query: { type: 'string', required: true, maxBytes: 2048 },
  };
}
