'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "app-ecommerce-order-list",
  "file": "app-ecommerce-order-list.rnv",
  "hash": "e4d84ab8fd40f735a15940bb53d08c530bb497e3019f411242703891446621fa",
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
data.$sys.startSection('title', 'Kanban | Mama Africa VIP', _out.length);
_out += "\nOrders\n";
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
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n  id=\"order-list-page\"\n  data-orders-url=\"/admin/orders/datatable\"\n  data-show-url=\"/admin/orders/:id\"\n  data-receipt-url=\"/admin/orders/:id/receipt\"\n  data-void-url=\"/admin/orders/:id/void\"\n  data-create-url=\"/app-sales-create\">\n\n  <div class=\"d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-6 row-gap-4\">\n    <div>\n      <h4 class=\"mb-1\">Orders</h4>\n      <p class=\"mb-0\">Track employee sales, payments, receipts, and voided orders.</p>\n    </div>\n    <div class=\"d-flex gap-3\">\n      <button type=\"button\" class=\"btn btn-label-secondary\" id=\"order-list-refresh\">\n        <i class=\"icon-base ti tabler-refresh me-1\"></i> Refresh\n      </button>\n      <a href=\"/app-sales-create\" class=\"btn btn-primary\">\n        <i class=\"icon-base ti tabler-cash-register me-1\"></i> Sell / Place Order\n      </a>\n    </div>\n  </div>\n\n  <!-- Order List Widgets -->\n  <div class=\"card mb-6\">\n    <div class=\"card-widget-separator-wrapper\">\n      <div class=\"card-body card-widget-separator\">\n        <div class=\"row gy-4 gy-sm-1\">\n          <div class=\"col-sm-6 col-lg-3\">\n            <div class=\"d-flex justify-content-between align-items-start card-widget-1 border-end pb-4 pb-sm-0\">\n              <div>\n                <h4 class=\"mb-0\" data-order-summary=\"todayRevenue\">RWF 0</h4>\n                <p class=\"mb-0\">Today's Revenue</p>\n                <small class=\"text-muted\"><span data-order-summary=\"todayOrders\">0</span> orders today</small>\n              </div>\n              <span class=\"avatar me-sm-6\">\n                <span class=\"avatar-initial bg-label-success rounded text-heading\">\n                  <i class=\"icon-base ti tabler-cash icon-26px text-heading\"></i>\n                </span>\n              </span>\n            </div>\n            <hr class=\"d-none d-sm-block d-lg-none me-6\" />\n          </div>\n          <div class=\"col-sm-6 col-lg-3\">\n            <div class=\"d-flex justify-content-between align-items-start card-widget-2 border-end pb-4 pb-sm-0\">\n              <div>\n                <h4 class=\"mb-0\" data-order-summary=\"paidOrders\">0</h4>\n                <p class=\"mb-0\">Paid Orders</p>\n                <small class=\"text-muted\"><span data-order-summary=\"totalOrders\">0</span> listed orders</small>\n              </div>\n              <span class=\"avatar p-2 me-lg-6\">\n                <span class=\"avatar-initial bg-label-secondary rounded\">\n                  <i class=\"icon-base ti tabler-checks icon-26px text-heading\"></i>\n                </span>\n              </span>\n            </div>\n            <hr class=\"d-none d-sm-block d-lg-none\" />\n          </div>\n          <div class=\"col-sm-6 col-lg-3\">\n            <div class=\"d-flex justify-content-between align-items-start border-end pb-4 pb-sm-0 card-widget-3\">\n              <div>\n                <h4 class=\"mb-0\" data-order-summary=\"revenue\">RWF 0</h4>\n                <p class=\"mb-0\">Listed Revenue</p>\n                <small class=\"text-muted\">Current filters</small>\n              </div>\n              <span class=\"avatar p-2 me-sm-6\">\n                <span class=\"avatar-initial bg-label-secondary rounded\">\n                  <i class=\"icon-base ti tabler-wallet icon-26px text-heading\"></i>\n                </span>\n              </span>\n            </div>\n          </div>\n          <div class=\"col-sm-6 col-lg-3\">\n            <div class=\"d-flex justify-content-between align-items-start\">\n              <div>\n                <h4 class=\"mb-0\" data-order-summary=\"balanceDue\">RWF 0</h4>\n                <p class=\"mb-0\">Balance Due</p>\n                <small class=\"text-muted\"><span data-order-summary=\"voidedOrders\">0</span> voided/cancelled</small>\n              </div>\n              <span class=\"avatar p-2\">\n                <span class=\"avatar-initial bg-label-secondary rounded\">\n                  <i class=\"icon-base ti tabler-alert-octagon icon-26px text-heading\"></i>\n                </span>\n              </span>\n            </div>\n          </div>\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <!-- Filters -->\n  <div class=\"card mb-6\">\n    <div class=\"card-body\">\n      <div class=\"row g-4\">\n        <div class=\"col-md-4 col-lg-3\">\n          <label class=\"form-label\" for=\"order-filter-status\">Order Status</label>\n          <select id=\"order-filter-status\" class=\"form-select\" data-order-filter=\"status\">\n            <option value=\"\">All statuses</option>\n            <option value=\"completed\">Completed</option>\n            <option value=\"open\">Open</option>\n            <option value=\"voided\">Voided</option>\n            <option value=\"cancelled\">Cancelled</option>\n            <option value=\"refunded\">Refunded</option>\n          </select>\n        </div>\n        <div class=\"col-md-4 col-lg-3\">\n          <label class=\"form-label\" for=\"order-filter-payment\">Payment Status</label>\n          <select id=\"order-filter-payment\" class=\"form-select\" data-order-filter=\"payment\">\n            <option value=\"\">All payments</option>\n            <option value=\"paid\">Paid</option>\n            <option value=\"partial\">Partial</option>\n            <option value=\"unpaid\">Unpaid</option>\n          </select>\n        </div>\n        <div class=\"col-md-4 col-lg-3\">\n          <label class=\"form-label\" for=\"order-filter-method\">Payment Method</label>\n          <select id=\"order-filter-method\" class=\"form-select\" data-order-filter=\"method\">\n            <option value=\"\">All methods</option>\n            <option value=\"cash\">Cash</option>\n            <option value=\"momo\">Mobile Money</option>\n            <option value=\"card\">Card</option>\n            <option value=\"bank\">Bank</option>\n            <option value=\"other\">Other</option>\n          </select>\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <!-- Order List Table -->\n  <div class=\"card\">\n    <div class=\"card-datatable table-responsive\">\n      <table class=\"datatables-order table border-top\">\n        <thead>\n          <tr>\n            <th></th>\n            <th></th>\n            <th>Order</th>\n            <th>Date</th>\n            <th>Customer</th>\n            <th>Items</th>\n            <th>Total</th>\n            <th>Payment</th>\n            <th>Status</th>\n            <th>Method</th>\n            <th>Employee</th>\n            <th>Actions</th>\n          </tr>\n        </thead>\n      </table>\n    </div>\n  </div>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<!-- Vendors JS -->\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables-bootstrap5.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n  <!-- Page JS -->\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-ecommerce-order-list.js?v=rawnode-orders-1'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('buildscript', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
