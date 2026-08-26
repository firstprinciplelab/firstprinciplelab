'use strict';

import { CacheStoreDefinition } from '#cache/studio/index.js';

export default class SecureStorePreset extends CacheStoreDefinition {
  static id = 'secure';
  static driver = 'memory+redis';
  static tiered = true;
  static redisRequired = true;
  static encryption = true;
  static consistency = 'l2-required';
  static limits = Object.freeze({ maxItems: 100000, maxBytes: 256 * 1024 * 1024 });
}
