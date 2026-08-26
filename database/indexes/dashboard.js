// database/indexes/dashboard.js

import { Order } from '../../app/Models/Order.js';
import { Product } from '../../app/Models/Product.js';
import { User } from '../../app/Models/User.js';

export async function syncDashboardIndexes() {
  await Order.createIndexes([
    { key: { createdAt: -1, status: 1 }, name: 'orders_dashboard_created_status_idx' },
    { key: { payment_status: 1, createdAt: -1 }, name: 'orders_dashboard_payment_status_idx' },
    { key: { payment_method: 1, createdAt: -1 }, name: 'orders_dashboard_payment_method_idx' },
    { key: { 'line_items.product_id': 1, createdAt: -1 }, name: 'orders_dashboard_line_items_product_idx' },
  ]);

  await Product.createIndexes([
    { key: { status: 1, stock: 1, updatedAt: -1 }, name: 'products_dashboard_status_stock_idx' },
  ]);

  await User.createIndexes([
    { key: { status: 1, role: 1 }, name: 'users_dashboard_status_role_idx' },
  ]);
}