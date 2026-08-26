// database/indexes/crm-dashboard.js

import { Order } from '../../app/Models/Order.js';
import { User } from '../../app/Models/User.js';
import { Product } from '../../app/Models/Product.js';

export async function syncCrmDashboardIndexes() {
  await Order.createIndexes([
    {
      key: { createdAt: -1, status: 1 },
      name: 'crm_orders_created_status_idx',
    },
    {
      key: { customer_phone: 1, customer_name: 1, createdAt: -1 },
      name: 'crm_orders_customer_lookup_idx',
    },
    {
      key: { employee_id: 1, employee_name: 1, createdAt: -1 },
      name: 'crm_orders_employee_lookup_idx',
    },
    {
      key: { payment_status: 1, balance_due: 1, createdAt: -1 },
      name: 'crm_orders_payment_balance_idx',
    },
    {
      key: { payment_method: 1, createdAt: -1 },
      name: 'crm_orders_payment_method_idx',
    },
  ]);

  await User.createIndexes([
    {
      key: { role: 1, status: 1, createdAt: -1 },
      name: 'crm_users_role_status_created_idx',
    },
    {
      key: { phone: 1 },
      name: 'crm_users_phone_idx',
      sparse: true,
    },
  ]);

  await Product.createIndexes([
    {
      key: { status: 1, stock: 1, updatedAt: -1 },
      name: 'crm_products_stock_watch_idx',
    },
  ]);
}