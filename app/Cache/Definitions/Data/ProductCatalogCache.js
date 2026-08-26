'use strict';

import { CacheDefinition } from '#cache/studio/index.js';

export default class ProductCatalogCache extends CacheDefinition {
  static id = 'product-catalog';
  static store = 'app';
  static scope = 'tenant';
  static namespace = 'catalog:tenant:{tenantId}';
  static keyTemplate = '{locale}:{page}:{filtersHash}';
  static variables = Object.freeze({
    tenantId: Object.freeze({ type: 'string', required: true, maxBytes: 128, sensitive: true }),
    locale: Object.freeze({ type: 'string', required: true, maxBytes: 16 }),
    page: Object.freeze({ type: 'integer', required: true }),
    filtersHash: Object.freeze({ type: 'string', required: true, maxBytes: 128 }),
  });
  static tags = Object.freeze(['products', 'tenant:{tenantId}', 'catalog:{locale}']);
  static ttl = '15m';
  static swr = Object.freeze({ staleFor: '5m', staleIfError: true });
  static jitter = '8%';
  static consistency = 'eventual';
  static failurePolicy = 'open';
  static l2 = true;
  static maxValueBytes = 2 * 1024 * 1024;
  static cardinality = Object.freeze({ bounded: true, maximum: 1_000_000, variables: ['tenantId', 'locale', 'page', 'filtersHash'] });
  static invalidateOn = Object.freeze(['product:created', 'product:updated', 'product:deleted', 'catalog:published']);
  static sourceOfTruth = 'products.repository';

  static async load({ app, variables, signal }) {
    signal?.throwIfAborted?.();
    return await app.resolve('products.repository').catalog({ ...variables, signal });
  }
}
