// database/indexes/products.js

import { Product } from '../../app/Models/Product.js';

export async function syncProductIndexes() {
  await Product.createIndexes([
    {
      key: { slug: 1 },
      name: 'products_slug_unique',
      unique: true,
    },

    {
      key: { sku: 1 },
      name: 'products_sku_unique',
      unique: true,
    },

    {
      key: { status: 1, deletedAt: 1, createdAt: -1 },
      name: 'products_listing_idx',
    },

    {
      key: { category_id: 1, status: 1 },
      name: 'products_category_status_idx',
    },

    {
      key: { tags: 1 },
      name: 'products_tags_idx',
    },
  ]);
}