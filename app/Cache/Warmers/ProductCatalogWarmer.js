'use strict';

import { CacheWarmerDefinition } from '#cache/studio/index.js';

export default class ProductCatalogWarmer extends CacheWarmerDefinition {
  static id = 'product-catalog';
  static cache = 'product-catalog';
  static concurrency = 8;
  static batchSize = 100;
  static maxItems = 10_000;
  static timeout = '2m';

  static async entries({ app, signal }) {
    signal?.throwIfAborted?.();
    const tenants = await app.resolve('tenants.repository').activeIds({ signal });
    return tenants.flatMap((tenantId) => ['en', 'fr'].map((locale) => ({
      tenantId,
      locale,
      page: 1,
      filtersHash: 'default',
    })));
  }
}
