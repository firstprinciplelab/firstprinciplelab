// database/indexes/logistics-dashboard.js

import { Order } from '../../app/Models/Order.js';
import { Product } from '../../app/Models/Product.js';

export async function syncLogisticsDashboardIndexes() {
  await Order.createIndexes([
    { key: { createdAt: -1, status: 1 }, name: 'logistics_orders_created_status_idx' },
    { key: { payment_status: 1, balance_due: 1, createdAt: -1 }, name: 'logistics_orders_payment_balance_idx' },
    { key: { order_type: 1, createdAt: -1 }, name: 'logistics_orders_type_created_idx' },
    { key: { 'line_items.product_id': 1, createdAt: -1 }, name: 'logistics_orders_items_product_idx' },
  ]);

  await Product.createIndexes([
    { key: { status: 1, stock: 1, updatedAt: -1 }, name: 'logistics_products_status_stock_idx' },
    { key: { category_id: 1, status: 1, stock: 1 }, name: 'logistics_products_category_stock_idx' },
  ]);
}