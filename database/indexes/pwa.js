// database/indexes/pwa.js

import { Order } from '../../app/Models/Order.js';

export async function syncPwaIndexes() {
  await Order.createIndexes([
    {
      key: { offline_idempotency_key: 1 },
      name: 'orders_offline_idempotency_unique',
      unique: true,
      sparse: true,
    },
    {
      key: { source: 1, sync_status: 1, createdAt: -1 },
      name: 'orders_source_sync_status_idx',
    },
  ]);
}