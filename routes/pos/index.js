"use strict";

import { Router } from "#Router";

import { ProductController } from '#controllers/Admin/ProductController.js';

import SalesController from '#controllers/Admin/SalesController.js';
import OrderController from '#controllers/Admin/OrderController.js';
import OrderDetailsController from '#controllers/Admin/OrderDetailsController.js';
import UserController from '#controllers/Admin/UserController.js';
import CategoryController from '#controllers/Admin/CategoryController.js';
import FaqController from '#controllers/Admin/FaqController.js';
import DashboardController from '#controllers/Admin/DashboardController.js';
import CrmDashboardController from '#controllers/Admin/CrmDashboardController.js';
import AnalyticsDashboardController from '#controllers/Admin/AnalyticsDashboardController.js';
import LogisticsDashboardController from '#controllers/Admin/LogisticsDashboardController.js';
import AccessPermissionController from '#controllers/Admin/AccessPermissionController.js';
import AccessRoleController from '#controllers/Admin/AccessRoleController.js';



// Access middleware aliases are installed by src/foundation/providers/AccessServiceProvider.js.
// `staff` is the employee/cashier/server role in the current User model.
const CUSTOMER_AREA = 'role:customer|admin|super-admin';
const EMPLOYEE_AREA = 'role:staff|admin|super-admin';
const ADMIN_AREA = 'role:admin|super-admin';
const SUPER_ADMIN_AREA = 'role:super-admin';

Router.get('/app-sales-create', [SalesController, 'create'])
  .middleware('auth',EMPLOYEE_AREA)
  .name('sales.create');

Router.get('/admin/sales/products', [SalesController, 'products'])
  .middleware('auth',EMPLOYEE_AREA)
  .name('sales.products');

Router.post('/admin/orders', [SalesController, 'store'])
  .middleware('auth',EMPLOYEE_AREA)
  .name('orders.store');

// Employee can fetch a just-created order/receipt; admin can too.
Router.get('/admin/orders/:id', [SalesController, 'show'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('orders.show');

Router.get('/pages-faq', [FaqController, 'index'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('pages.faq');

Router.get('/admin/faqs', [FaqController, 'data'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.faqs.data');

Router.get('/admin/faqs/search', [FaqController, 'data'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.faqs.search');

/* -------------------------------------------------------------------------- */
/* Order details / receipts                                                    */
/* -------------------------------------------------------------------------- */

Router.get('/app-ecommerce-order-details', [OrderDetailsController, 'index'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.orders.details.page');

Router.get('/app-ecommerce-order-details/:id', [OrderDetailsController, 'index'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.orders.details.page.id');

Router.get('/admin/orders/latest/details', [OrderDetailsController, 'show'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.orders.latest.details');

Router.get('/admin/orders/:id/details', [OrderDetailsController, 'show'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.orders.details.json');

Router.get('/admin/orders/:id/items', [OrderDetailsController, 'items'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.orders.items');

Router.get('/admin/orders/:id/receipt', [OrderDetailsController, 'receipt'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.orders.receipt');

Router.get('/admin/order-details', [OrderDetailsController, 'show'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.orders.details.latest');

Router.get('/admin/order-details/:id', [OrderDetailsController, 'show'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.orders.details');

Router.get('/admin/order-details/:id/items', [OrderDetailsController, 'items'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.orders.details.items');

Router.get('/admin/order-details/:id/receipt', [OrderDetailsController, 'receipt'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.orders.details.receipt');

// Voids/cancels are admin-only because they affect revenue and stock.
Router.post('/admin/orders/:id/void', [OrderDetailsController, 'void'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.orders.void');

Router.post('/admin/order-details/:id/void', [OrderDetailsController, 'void'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.orders.details.void');

/* -------------------------------------------------------------------------- */
/* Admin dashboards / reporting                                                */
/* -------------------------------------------------------------------------- */



// Router.get('/', [DashboardController, 'index'])
//   .middleware('auth', EMPLOYEE_AREA)
//   .name('app.ecommerce.dashboard');

Router.get('/app-ecommerce-dashboard', [DashboardController, 'index'])
  //.middleware('auth', ADMIN_AREA)
  .name('app.ecommerce.dashboard');

Router.get('/admin/dashboard/summary', [DashboardController, 'summary'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.dashboard.summary');

Router.get('/dashboards-crm', [CrmDashboardController, 'index'])
  .middleware('auth', ADMIN_AREA)
  .name('dashboards.crm');

Router.get('/admin/crm/summary', [CrmDashboardController, 'summary'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.crm.summary');

Router.get('/dashboards-analytics', [AnalyticsDashboardController, 'index'])
  .middleware('auth', ADMIN_AREA)
  .name('dashboards.analytics');

Router.get('/admin/analytics/summary', [AnalyticsDashboardController, 'summary'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.analytics.summary');

Router.get('/app-logistics-dashboard', [LogisticsDashboardController, 'index'])
  .middleware('auth', ADMIN_AREA)
  .name('app.logistics.dashboard');

Router.get('/admin/logistics/summary', [LogisticsDashboardController, 'summary'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.logistics.summary');

/* -------------------------------------------------------------------------- */
/* Admin product management                                                    */
/* -------------------------------------------------------------------------- */

Router.get('/app-ecommerce-product-list', [ProductController, 'index'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.products.index');

Router.get('/app-ecommerce-product-add', [ProductController, 'create'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.products.create.page');

Router.get('/admin/products/create', [ProductController, 'create'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.products.create');

Router.post('/admin/products', [ProductController, 'store'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.products.store');

Router.post('/admin/products/media', [ProductController, 'storeMedia'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.products.media');

Router.get('/admin/products/datatable', [ProductController, 'datatable'])
  .middleware('auth',EMPLOYEE_AREA)
  .name('admin.products.datatable');

Router.patch('/admin/products/:id/stock', [ProductController, 'toggleStock'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.products.stock');

Router.get('/admin/products/:id', [ProductController, 'show'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.products.show');

Router.patch('/admin/products/:id', [ProductController, 'update'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.products.update');

Router.delete('/admin/products/:id', [ProductController, 'destroy'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.products.destroy');

/* -------------------------------------------------------------------------- */
/* Admin order management                                                      */
/* -------------------------------------------------------------------------- */

Router.get('/app-ecommerce-order-list', [OrderController, 'index'])
  .middleware('auth', ADMIN_AREA)
  .name('app.ecommerce.order.list');

Router.get('/admin/orders/datatable', [OrderController, 'datatable'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.orders.datatable');

Router.get('/admin/orders/:id', [OrderController, 'show'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.orders.show');

Router.post('/admin/orders/:id/cancel', [OrderController, 'cancel'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.orders.cancel');

/* -------------------------------------------------------------------------- */
/* Admin category management                                                   */
/* -------------------------------------------------------------------------- */

Router.get('/app-ecommerce-category-list', [CategoryController, 'index'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.categories.index');

Router.get('/admin/categories/datatable', [CategoryController, 'datatable'])
  .middleware('auth',EMPLOYEE_AREA)
  .name('admin.categories.datatable');

Router.post('/admin/categories', [CategoryController, 'store'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.categories.store');

Router.post('/admin/categories/media', [CategoryController, 'storeMedia'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.categories.media');

Router.get('/admin/categories/:id', [CategoryController, 'show'])
  .middleware('auth',EMPLOYEE_AREA)
  .name('admin.categories.show');

Router.patch('/admin/categories/:id', [CategoryController, 'update'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.categories.update');

Router.patch('/admin/categories/:id/status', [CategoryController, 'updateStatus'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.categories.status');

Router.delete('/admin/categories/:id', [CategoryController, 'destroy'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.categories.destroy');

/* -------------------------------------------------------------------------- */
/* Admin users / content                                                       */
/* -------------------------------------------------------------------------- */

Router.get('/app-user-list', [UserController, 'index'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.users.index');

Router.get('/app-user-view-account', (req, res) => {
  res.render('app-user-view-account');
}).middleware('auth', ADMIN_AREA)
  .name('admin.users.view.account');

Router.get('/admin/users/datatable', [UserController, 'datatable'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.users.datatable');

Router.post('/admin/users', [UserController, 'store'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.users.store');

Router.get('/admin/users/:id', [UserController, 'show'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.users.show');

Router.patch('/admin/users/:id', [UserController, 'update'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.users.update');

Router.patch('/admin/users/:id/status', [UserController, 'updateStatus'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.users.status');

Router.patch('/admin/users/:id/verify-email', [UserController, 'verifyEmail'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.users.verifyEmail');

Router.delete('/admin/users/:id', [UserController, 'destroy'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.users.destroy');

Router.post('/admin/faqs', [FaqController, 'store'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.faqs.store');

Router.patch('/admin/faqs/:id', [FaqController, 'update'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.faqs.update');

Router.delete('/admin/faqs/:id', [FaqController, 'destroy'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.faqs.destroy');

/* -------------------------------------------------------------------------- */
/* Dev/admin-only routes                                                       */
/* -------------------------------------------------------------------------- */

Router.get('/app-access-permission', [AccessPermissionController, 'index'])
  .middleware('auth', ADMIN_AREA)
  .name('app.access.permission');

Router.get('/admin/access/permissions/datatable', [AccessPermissionController, 'datatable'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.access.permissions.datatable');

Router.get('/admin/access/roles/options', [AccessPermissionController, 'roles'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.access.roles.options');

Router.post('/admin/access/permissions', [AccessPermissionController, 'store'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.access.permissions.store');

Router.get('/admin/access/permissions/:id', [AccessPermissionController, 'show'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.access.permissions.show');

Router.patch('/admin/access/permissions/:id', [AccessPermissionController, 'update'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.access.permissions.update');

Router.delete('/admin/access/permissions/:id', [AccessPermissionController, 'destroy'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.access.permissions.destroy');


Router.get('/app-access-roles', [AccessRoleController, 'index'])
  .middleware('auth', ADMIN_AREA)
  .name('app.access.roles');

Router.get('/admin/access/roles/datatable', [AccessRoleController, 'datatable'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.access.roles.datatable');

Router.get('/admin/access/roles/users', [AccessRoleController, 'users'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.access.roles.users');

Router.get('/admin/access/roles/permissions', [AccessRoleController, 'permissions'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.access.roles.permissions');

Router.post('/admin/access/roles', [AccessRoleController, 'store'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.access.roles.store');

Router.get('/admin/access/roles/:id', [AccessRoleController, 'show'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.access.roles.show');

Router.patch('/admin/access/roles/:id', [AccessRoleController, 'update'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.access.roles.update');

Router.delete('/admin/access/roles/:id', [AccessRoleController, 'destroy'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.access.roles.destroy');


export default Router;