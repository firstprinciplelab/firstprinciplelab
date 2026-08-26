// database/indexes/analytics-dashboard.js

import { Order } from '../../app/Models/Order.js';
import { Product } from '../../app/Models/Product.js';
import { Category } from '../../app/Models/Category.js';
import { User } from '../../app/Models/User.js';

export async function syncAnalyticsDashboardIndexes() {
  await Order.createIndexes([
    { key: { createdAt: -1, status: 1 }, name: 'analytics_orders_created_status_idx' },
    { key: { payment_method: 1, createdAt: -1 }, name: 'analytics_orders_payment_method_idx' },
    { key: { payment_status: 1, balance_due: 1, createdAt: -1 }, name: 'analytics_orders_payment_balance_idx' },
    { key: { employee_id: 1, employee_name: 1, createdAt: -1 }, name: 'analytics_orders_employee_idx' },
    { key: { 'line_items.product_id': 1, createdAt: -1 }, name: 'analytics_orders_line_items_product_idx' },
  ]);

  await Product.createIndexes([
    { key: { status: 1, stock: 1, updatedAt: -1 }, name: 'analytics_products_status_stock_idx' },
    { key: { category_id: 1, status: 1, stock: 1 }, name: 'analytics_products_category_status_idx' },
    { key: { sku: 1 }, name: 'analytics_products_sku_idx' },
  ]);

  await Category.createIndexes([
    { key: { active: 1, sort_order: 1, name: 1 }, name: 'analytics_categories_active_sort_idx' },
  ]);

  await User.createIndexes([
    { key: { status: 1, role: 1, createdAt: -1 }, name: 'analytics_users_status_role_idx' },
  ]);
}