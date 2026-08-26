'use strict';

import { CacheIntegrationDefinition } from '#cache/studio/index.js';

export default class ViewCacheIntegration extends CacheIntegrationDefinition {
  static id = 'view-cache';
  static owner = 'view';
  static sourceOfTruth = 'rawnode-view';
  static definitions = Object.freeze(['product-catalog']);
  static events = Object.freeze(['view:manifest:changed', 'product:published']);
  static transactional = false;
}
