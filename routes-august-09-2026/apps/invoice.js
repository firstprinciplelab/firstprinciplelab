"use strict";

import { Router } from "#Router";

import InvoiceController from '#controllers/Admin/InvoiceController.js';





// Access middleware aliases are installed by src/foundation/providers/AccessServiceProvider.js.
// `staff` is the employee/cashier/server role in the current User model.
const CUSTOMER_AREA = 'role:customer|admin|super-admin';
const EMPLOYEE_AREA = 'role:staff|admin|super-admin';
const ADMIN_AREA = 'role:admin|super-admin';
const SUPER_ADMIN_AREA = 'role:super-admin';

Router.get('/app-invoice-list', [InvoiceController, 'index'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('app.invoice.list');

Router.get('/admin/invoices/datatable', [InvoiceController, 'datatable'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.invoices.datatable');

// Keep specific routes before /admin/invoices/:id.
Router.post('/admin/invoices/sync-orders', [InvoiceController, 'syncOrders'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.invoices.syncOrders');

Router.post('/admin/invoices/:id/duplicate', [InvoiceController, 'duplicate'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.invoices.duplicate');

Router.patch('/admin/invoices/:id/status', [InvoiceController, 'updateStatus'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.invoices.status');

Router.get('/admin/invoices/:id', [InvoiceController, 'show'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.invoices.show');

Router.delete('/admin/invoices/:id', [InvoiceController, 'destroy'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.invoices.destroy');




  // routes/web.js — consolidated Invoice routes
// Import near the other admin controllers:
// import InvoiceController from '#controllers/Admin/InvoiceController.js';

Router.get('/app-invoice-list', [InvoiceController, 'index'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('app.invoice.list');

Router.get('/app-invoice-preview', [InvoiceController, 'previewPage'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('app.invoice.preview');

Router.get('/app-invoice-preview/:id', [InvoiceController, 'previewPage'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('app.invoice.preview.id');

Router.get('/app-invoice-edit', [InvoiceController, 'editPage'])
  .middleware('auth', ADMIN_AREA)
  .name('app.invoice.edit');

Router.get('/app-invoice-edit/:id', [InvoiceController, 'editPage'])
  .middleware('auth', ADMIN_AREA)
  .name('app.invoice.edit.id');

Router.get('/admin/invoices/datatable', [InvoiceController, 'datatable'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.invoices.datatable');

// Static and latest routes must remain before /admin/invoices/:id.
Router.get('/admin/invoices/latest/preview', [InvoiceController, 'latestPreview'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.invoices.latest.preview');

Router.get('/admin/invoices/latest/edit', [InvoiceController, 'latestEdit'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.invoices.latest.edit');

Router.get('/admin/invoices/catalog/products', [InvoiceController, 'products'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.invoices.catalog.products');

Router.get('/admin/invoices/catalog/customers', [InvoiceController, 'customers'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.invoices.catalog.customers');

Router.post('/admin/invoices/sync-orders', [InvoiceController, 'syncOrders'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.invoices.syncOrders');

// Specific per-invoice routes must remain before the generic show route.
Router.get('/admin/invoices/:id/preview', [InvoiceController, 'preview'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.invoices.preview');

Router.get('/admin/invoices/:id/edit', [InvoiceController, 'edit'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.invoices.edit');

Router.get('/admin/invoices/:id/print', [InvoiceController, 'print'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.invoices.print');

Router.get('/admin/invoices/:id/download', [InvoiceController, 'download'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.invoices.download');

Router.get('/admin/invoices/:id/payments', [InvoiceController, 'payments'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.invoices.payments');

Router.post('/admin/invoices/:id/payments', [InvoiceController, 'recordPayment'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.invoices.payments.store');

Router.get('/admin/invoices/:id/activity', [InvoiceController, 'activity'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.invoices.activity');

Router.post('/admin/invoices/:id/send', [InvoiceController, 'sendInvoice'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.invoices.send');

Router.post('/admin/invoices/:id/duplicate', [InvoiceController, 'duplicate'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.invoices.duplicate');

Router.patch('/admin/invoices/:id/status', [InvoiceController, 'updateStatus'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.invoices.status');

Router.patch('/admin/invoices/:id', [InvoiceController, 'update'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.invoices.update');

Router.get('/admin/invoices/:id', [InvoiceController, 'show'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.invoices.show');

Router.delete('/admin/invoices/:id', [InvoiceController, 'destroy'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.invoices.destroy');



  // routes/invoice-add-routes.js
// Import near your other admin controllers:
// import InvoiceController from '#controllers/Admin/InvoiceController.js';

Router.get('/app-invoice-add', [InvoiceController, 'addPage'])
  .middleware('auth', ADMIN_AREA)
  .name('app.invoice.add');

// Keep static create/bootstrap and catalog routes before /admin/invoices/:id.
Router.get('/admin/invoices/create/bootstrap', [InvoiceController, 'createBootstrap'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.invoices.create.bootstrap');

Router.post('/admin/invoices', [InvoiceController, 'store'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.invoices.store');
export default Router;
