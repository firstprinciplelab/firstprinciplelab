'use strict';

import { CacheStoreDefinition } from '#cache/studio/index.js';

export default class AppStorePreset extends CacheStoreDefinition {
  static id = 'app';
  static driver = 'memory+redis';
  static tiered = true;
  static redisRequired = false;
  static consistency = 'eventual';
  static limits = Object.freeze({ maxItems: 100000, maxBytes: 512 * 1024 * 1024 });
}
