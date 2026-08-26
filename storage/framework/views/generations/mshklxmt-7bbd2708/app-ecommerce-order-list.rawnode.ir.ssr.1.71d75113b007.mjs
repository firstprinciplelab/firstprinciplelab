'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "app-ecommerce-order-list.rawnode",
  "file": "app-ecommerce-order-list.rawnode.rnv",
  "hash": "71d75113b007531c641e94b95a18c5f2e2967adecf3c6d951872cc735023e1b7",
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
data.$sys.startSection('title', 'Orders - Mama Africa VIP', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables.bootstrap5.css'))));
_out += "\"";
_out += " />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-responsive-bs5/responsive.bootstrap5.css'))));
_out += "\"";
_out += " />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-buttons-bs5/buttons.bootstrap5.css'))));
_out += "\"";
_out += " />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n  id=\"order-list-page\"\n  data-orders-url=\"/admin/orders/datatable\"\n  data-create-url=\"/app-sales-create\"\n  data-void-url=\"/admin/orders/:id/void\"\n>\n  <div class=\"d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-6 row-gap-4\">\n    <div>\n      <h4 class=\"mb-1\">Orders</h4>\n      <p class=\"mb-0\">Track bar sales, payments, stock adjustments, and employee activity.</p>\n    </div>\n    <div class=\"d-flex gap-3\">\n      <a href=\"/app-sales-create\" class=\"btn btn-success\">\n        <i class=\"icon-base ti tabler-cash-register me-1\"></i> Sell / Place Order\n      </a>\n    </div>\n  </div>\n\n  <!-- Order List Widget -->\n  <div class=\"card mb-6\">\n    <div class=\"card-widget-separator-wrapper\">\n      <div class=\"card-body card-widget-separator\">\n        <div class=\"row gy-4 gy-sm-1\">\n          <div class=\"col-sm-6 col-lg-3\">\n            <div class=\"d-flex justify-content-between align-items-start card-widget-1 border-end pb-4 pb-sm-0\">\n              <div>\n                <h4 class=\"mb-0\" data-order-summary=\"todayRevenue\">RWF 0</h4>\n                <p class=\"mb-0\">Today Revenue</p>\n              </div>\n              <span class=\"avatar me-sm-6\">\n                <span class=\"avatar-initial bg-label-success rounded text-heading\">\n                  <i class=\"icon-base ti tabler-cash icon-26px text-heading\"></i>\n                </span>\n              </span>\n            </div>\n            <hr class=\"d-none d-sm-block d-lg-none me-6\" />\n          </div>\n\n          <div class=\"col-sm-6 col-lg-3\">\n            <div class=\"d-flex justify-content-between align-items-start card-widget-2 border-end pb-4 pb-sm-0\">\n              <div>\n                <h4 class=\"mb-0\" data-order-summary=\"completed\">0</h4>\n                <p class=\"mb-0\">Completed Orders</p>\n              </div>\n              <span class=\"avatar p-2 me-lg-6\">\n                <span class=\"avatar-initial bg-label-secondary rounded\">\n                  <i class=\"icon-base ti tabler-checks icon-26px text-heading\"></i>\n                </span>\n              </span>\n            </div>\n            <hr class=\"d-none d-sm-block d-lg-none\" />\n          </div>\n\n          <div class=\"col-sm-6 col-lg-3\">\n            <div class=\"d-flex justify-content-between align-items-start border-end pb-4 pb-sm-0 card-widget-3\">\n              <div>\n                <h4 class=\"mb-0\" data-order-summary=\"partial\">0</h4>\n                <p class=\"mb-0\">Partial / Balance Due</p>\n              </div>\n              <span class=\"avatar p-2 me-sm-6\">\n                <span class=\"avatar-initial bg-label-warning rounded\">\n                  <i class=\"icon-base ti tabler-wallet icon-26px text-heading\"></i>\n                </span>\n              </span>\n            </div>\n          </div>\n\n          <div class=\"col-sm-6 col-lg-3\">\n            <div class=\"d-flex justify-content-between align-items-start\">\n              <div>\n                <h4 class=\"mb-0\" data-order-summary=\"voided\">0</h4>\n                <p class=\"mb-0\">Voided / Cancelled</p>\n              </div>\n              <span class=\"avatar p-2\">\n                <span class=\"avatar-initial bg-label-danger rounded\">\n                  <i class=\"icon-base ti tabler-alert-octagon icon-26px text-heading\"></i>\n                </span>\n              </span>\n            </div>\n          </div>\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <!-- Filters -->\n  <div class=\"card mb-6\">\n    <div class=\"card-body\">\n      <div class=\"row g-4\">\n        <div class=\"col-md-3\">\n          <label class=\"form-label\" for=\"order-status-filter\">Order Status</label>\n          <select id=\"order-status-filter\" class=\"form-select\" data-order-filter>\n            <option value=\"\">All statuses</option>\n            <option value=\"completed\">Completed</option>\n            <option value=\"open\">Open</option>\n            <option value=\"voided\">Voided</option>\n            <option value=\"cancelled\">Cancelled</option>\n            <option value=\"refunded\">Refunded</option>\n          </select>\n        </div>\n        <div class=\"col-md-3\">\n          <label class=\"form-label\" for=\"order-payment-filter\">Payment</label>\n          <select id=\"order-payment-filter\" class=\"form-select\" data-order-filter>\n            <option value=\"\">All payments</option>\n            <option value=\"paid\">Paid</option>\n            <option value=\"partial\">Partial</option>\n            <option value=\"unpaid\">Unpaid</option>\n          </select>\n        </div>\n        <div class=\"col-md-3\">\n          <label class=\"form-label\" for=\"order-method-filter\">Method</label>\n          <select id=\"order-method-filter\" class=\"form-select\" data-order-filter>\n            <option value=\"\">All methods</option>\n            <option value=\"cash\">Cash</option>\n            <option value=\"momo\">Mobile Money</option>\n            <option value=\"card\">Card</option>\n            <option value=\"bank\">Bank</option>\n            <option value=\"other\">Other</option>\n          </select>\n        </div>\n        <div class=\"col-md-3\">\n          <label class=\"form-label\" for=\"order-date-filter\">Sale Date</label>\n          <input id=\"order-date-filter\" type=\"date\" class=\"form-control\" data-order-filter />\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <!-- Order List Table -->\n  <div class=\"card\">\n    <div class=\"card-datatable table-responsive\">\n      <table class=\"datatables-order table border-top\">\n        <thead>\n          <tr>\n            <th></th>\n            <th></th>\n            <th>order</th>\n            <th>date</th>\n            <th>customer</th>\n            <th>payment</th>\n            <th>status</th>\n            <th>method</th>\n            <th>total</th>\n            <th>actions</th>\n          </tr>\n        </thead>\n      </table>\n    </div>\n  </div>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables-bootstrap5.js'))));
_out += "\"";
_out += "></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-ecommerce-order-list.js'))));
_out += "?v=rawnode-orders-1";
_out += "\"";
_out += "></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
