'use strict';

import { CachePolicyDefinition } from '#cache/studio/index.js';

export default class CacheProductionPolicy extends CachePolicyDefinition {
  static id = 'cache-production';
  static environment = Object.freeze({ production: true });
  static decisions = Object.freeze({
    requireManifest: true,
    requireRedisForDistributed: true,
    requireEncryptionForSensitive: true,
    rejectUnboundedCardinality: true,
    requirePostCommitInvalidation: true,
    exposeValuesInStudio: false,
  });
}
