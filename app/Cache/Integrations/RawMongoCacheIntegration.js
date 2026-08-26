'use strict';

import { CacheIntegrationDefinition } from '#cache/studio/index.js';

export default class RawMongoCacheIntegration extends CacheIntegrationDefinition {
  static id = 'rawmongo';
  static owner = 'rawmongo';
  static sourceOfTruth = 'mongo';
  static definitions = Object.freeze(['user-profile', 'product-catalog']);
  static events = Object.freeze(['user:updated', 'product:updated', 'catalog:published']);
  static transactional = true;
}
