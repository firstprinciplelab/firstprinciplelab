'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "app-invoice-list",
  "file": "app-invoice-list.rnv",
  "hash": "b03cdf95bef5c723436cab5a8cace6218d61b66cc816be8b89dcc307e9868d77",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "layouts.app"
  ],
  "compilerMeta": {
    "compiler": "ir",
    "target": "ssr",
    "hydrate": true,
    "bindings": []
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
data.$sys.setExtends('layouts.app');
_out += "\n\n";
data.$sys.startSection('title', _out.length);
_out += "\nInvoice List\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " data-rn-head />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables.bootstrap5.css'))));
_out += "\"";
_out += " data-rn-head />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-responsive-bs5/responsive.bootstrap5.css'))));
_out += "\"";
_out += " data-rn-head />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-buttons-bs5/buttons.bootstrap5.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n<style data-rn-head>\n  #invoice-list-page .invoice-stat-card { min-height: 100%; }\n  #invoice-list-page .invoice-status-icon { width: 2rem; height: 2rem; display: inline-flex; align-items: center; justify-content: center; }\n  #invoice-list-page .invoice-client-avatar { flex: 0 0 auto; }\n  #invoice-list-page .invoice-actions { white-space: nowrap; }\n  #invoice-list-page .invoice-filter-row .form-select,\n  #invoice-list-page .invoice-filter-row .form-control { min-width: 9rem; }\n  #invoice-list-page .invoice-empty-state { padding: 3rem 1rem; text-align: center; color: var(--bs-secondary-color); }\n</style>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n  id=\"invoice-list-page\"\n  data-invoices-url=\"/admin/invoices/datatable\"\n  data-show-url=\"/admin/invoices/:id\"\n  data-status-url=\"/admin/invoices/:id/status\"\n  data-duplicate-url=\"/admin/invoices/:id/duplicate\"\n  data-delete-url=\"/admin/invoices/:id\"\n  data-sync-url=\"/admin/invoices/sync-orders\"\n  data-create-url=\"/app-invoice-add\"\n  data-preview-url=\"/app-invoice-preview?id=:id\"\n  data-edit-url=\"/app-invoice-edit?id=:id\"\n>\n  <div id=\"invoice-list-alert\" class=\"mb-4\"></div>\n\n  <div class=\"row g-6 mb-6\">\n    <div class=\"col-sm-6 col-xl-3\">\n      <div class=\"card invoice-stat-card\">\n        <div class=\"card-body d-flex align-items-center justify-content-between\">\n          <div>\n            <h4 class=\"mb-1\" id=\"invoice-stat-clients\">0</h4>\n            <p class=\"mb-0 text-body-secondary\">Clients</p>\n          </div>\n          <span class=\"avatar-initial rounded bg-label-secondary text-heading p-3\">\n            <i class=\"icon-base ti tabler-users icon-26px\"></i>\n          </span>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-sm-6 col-xl-3\">\n      <div class=\"card invoice-stat-card\">\n        <div class=\"card-body d-flex align-items-center justify-content-between\">\n          <div>\n            <h4 class=\"mb-1\" id=\"invoice-stat-invoices\">0</h4>\n            <p class=\"mb-0 text-body-secondary\">Invoices</p>\n          </div>\n          <span class=\"avatar-initial rounded bg-label-primary text-heading p-3\">\n            <i class=\"icon-base ti tabler-file-invoice icon-26px\"></i>\n          </span>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-sm-6 col-xl-3\">\n      <div class=\"card invoice-stat-card\">\n        <div class=\"card-body d-flex align-items-center justify-content-between\">\n          <div>\n            <h4 class=\"mb-1\" id=\"invoice-stat-paid\">RWF 0</h4>\n            <p class=\"mb-0 text-body-secondary\">Paid</p>\n          </div>\n          <span class=\"avatar-initial rounded bg-label-success text-heading p-3\">\n            <i class=\"icon-base ti tabler-circle-check icon-26px\"></i>\n          </span>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-sm-6 col-xl-3\">\n      <div class=\"card invoice-stat-card\">\n        <div class=\"card-body d-flex align-items-center justify-content-between\">\n          <div>\n            <h4 class=\"mb-1\" id=\"invoice-stat-unpaid\">RWF 0</h4>\n            <p class=\"mb-0 text-body-secondary\">Outstanding</p>\n          </div>\n          <span class=\"avatar-initial rounded bg-label-danger text-heading p-3\">\n            <i class=\"icon-base ti tabler-alert-circle icon-26px\"></i>\n          </span>\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"card\">\n    <div class=\"card-header border-bottom d-flex flex-column flex-lg-row align-items-start align-items-lg-center justify-content-between gap-3\">\n      <div>\n        <h5 class=\"mb-1\">Invoices</h5>\n        <p class=\"mb-0 text-body-secondary\">Order-linked and manually created billing documents.</p>\n      </div>\n\n      <div class=\"d-flex flex-wrap gap-2\">\n        <button type=\"button\" class=\"btn btn-label-secondary\" id=\"btn-sync-order-invoices\" data-no-sdspa>\n          <i class=\"icon-base ti tabler-refresh me-1\"></i>\n          Sync POS Orders\n        </button>\n        <a href=\"/app-invoice-add\" class=\"btn btn-primary\">\n          <i class=\"icon-base ti tabler-plus me-1\"></i>\n          Create Invoice\n        </a>\n      </div>\n    </div>\n\n    <div class=\"card-body border-bottom invoice-filter-row\">\n      <div class=\"row g-3 align-items-end\">\n        <div class=\"col-sm-6 col-lg-3\">\n          <label class=\"form-label\" for=\"invoice-status-filter\">Invoice status</label>\n          <select id=\"invoice-status-filter\" class=\"form-select\">\n            <option value=\"\">All statuses</option>\n            <option value=\"draft\">Draft</option>\n            <option value=\"issued\">Issued</option>\n            <option value=\"sent\">Sent</option>\n            <option value=\"viewed\">Viewed</option>\n            <option value=\"partial\">Partial payment</option>\n            <option value=\"paid\">Paid</option>\n            <option value=\"overdue\">Past due</option>\n            <option value=\"void\">Void</option>\n            <option value=\"cancelled\">Cancelled</option>\n          </select>\n        </div>\n\n        <div class=\"col-sm-6 col-lg-3\">\n          <label class=\"form-label\" for=\"invoice-payment-filter\">Payment status</label>\n          <select id=\"invoice-payment-filter\" class=\"form-select\">\n            <option value=\"\">All payments</option>\n            <option value=\"paid\">Paid</option>\n            <option value=\"partial\">Partial</option>\n            <option value=\"unpaid\">Unpaid</option>\n            <option value=\"refunded\">Refunded</option>\n          </select>\n        </div>\n\n        <div class=\"col-sm-6 col-lg-2\">\n          <label class=\"form-label\" for=\"invoice-from-filter\">Issued from</label>\n          <input id=\"invoice-from-filter\" type=\"date\" class=\"form-control\" />\n        </div>\n\n        <div class=\"col-sm-6 col-lg-2\">\n          <label class=\"form-label\" for=\"invoice-to-filter\">Issued to</label>\n          <input id=\"invoice-to-filter\" type=\"date\" class=\"form-control\" />\n        </div>\n\n        <div class=\"col-lg-2 d-flex gap-2\">\n          <button type=\"button\" class=\"btn btn-primary flex-grow-1\" id=\"btn-apply-invoice-filters\" data-no-sdspa>Apply</button>\n          <button type=\"button\" class=\"btn btn-label-secondary\" id=\"btn-reset-invoice-filters\" data-no-sdspa aria-label=\"Reset filters\">\n            <i class=\"icon-base ti tabler-refresh\"></i>\n          </button>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"card-datatable table-responsive\">\n      <table class=\"invoice-list-table table border-top\">\n        <thead>\n          <tr>\n            <th></th>\n            <th></th>\n            <th>Invoice</th>\n            <th>Status</th>\n            <th>Client</th>\n            <th class=\"text-end\">Total</th>\n            <th>Issued Date</th>\n            <th class=\"text-end\">Balance</th>\n            <th>Payment Status</th>\n            <th class=\"cell-fit\">Actions</th>\n          </tr>\n        </thead>\n        <tbody></tbody>\n      </table>\n    </div>\n  </div>\n\n  <div class=\"modal fade\" id=\"invoiceArchiveModal\" tabindex=\"-1\" aria-labelledby=\"invoiceArchiveModalTitle\" aria-hidden=\"true\">\n    <div class=\"modal-dialog modal-dialog-centered\">\n      <div class=\"modal-content\">\n        <div class=\"modal-header\">\n          <h5 class=\"modal-title\" id=\"invoiceArchiveModalTitle\">Archive invoice</h5>\n          <button type=\"button\" class=\"btn-close\" data-bs-dismiss=\"modal\" aria-label=\"Close\"></button>\n        </div>\n        <div class=\"modal-body\">\n          <div id=\"invoice-archive-alert\" class=\"mb-3\"></div>\n          <p class=\"mb-0\">Archive <strong id=\"invoice-archive-number\">this invoice</strong>? It will be removed from the active list but retained for audit history.</p>\n        </div>\n        <div class=\"modal-footer\">\n          <button type=\"button\" class=\"btn btn-label-secondary\" data-bs-dismiss=\"modal\">Cancel</button>\n          <button type=\"button\" class=\"btn btn-danger\" id=\"btn-confirm-invoice-archive\" data-no-sdspa>\n            <i class=\"icon-base ti tabler-archive me-1\"></i>\n            Archive\n          </button>\n        </div>\n      </div>\n    </div>\n  </div>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/moment/moment.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables-bootstrap5.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-invoice-list.js'))));
_out += "?v=invoice-list-enterprise-1";
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
