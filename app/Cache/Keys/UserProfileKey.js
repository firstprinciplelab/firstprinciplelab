'use strict';

import { CacheKeyDefinition } from '#cache/studio/index.js';

export default class UserProfileKey extends CacheKeyDefinition {
  static id = 'user-profile';
  static template = '{userId}';
  static variables = Object.freeze({
    tenantId: Object.freeze({ type: 'string', required: true, sensitive: true }),
    userId: Object.freeze({ type: 'string', required: true }),
  });
}
