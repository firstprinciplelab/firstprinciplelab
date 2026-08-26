'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "app-logistics-dashboard copy 3",
  "file": "app-logistics-dashboard copy 3.rnv",
  "hash": "f7c148306b02f3c7ff6b622ade86330a00c27f0877b0c9e5ad13c4b219fe3d27",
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
data.$sys.startSection('title', 'Logistics Dashboard | Mama Africa VIP', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/css/pages/app-logistics-dashboard.css'))));
_out += "\"";
_out += " />\n<style>\n  .mav-order-flow-card .card-body {\n    min-height: 260px;\n  }\n\n  .mav-flow-summary {\n    display: grid;\n    grid-template-columns: repeat(4, minmax(0, 1fr));\n    gap: .875rem;\n  }\n\n  .mav-flow-summary-item {\n    border: 1px solid var(--bs-border-color);\n    border-radius: .875rem;\n    padding: .875rem;\n    background: var(--bs-card-bg);\n    min-width: 0;\n  }\n\n  .mav-flow-summary-item .mav-flow-label {\n    font-size: .8125rem;\n    color: var(--bs-secondary-color);\n    white-space: nowrap;\n    overflow: hidden;\n    text-overflow: ellipsis;\n  }\n\n  .mav-flow-summary-item .mav-flow-value {\n    font-size: 1.35rem;\n    line-height: 1.1;\n    font-weight: 700;\n    color: var(--bs-heading-color);\n  }\n\n  .mav-flow-progress-shell {\n    position: relative;\n    width: 100%;\n    min-height: 56px;\n    padding: .35rem;\n    border: 1px solid var(--bs-border-color);\n    border-radius: 1rem;\n    background: rgba(var(--bs-primary-rgb), .06);\n    overflow: hidden;\n  }\n\n  .mav-flow-progress {\n    display: flex;\n    width: 100%;\n    height: 44px;\n    border-radius: .75rem;\n    overflow: hidden;\n    background: rgba(var(--bs-secondary-rgb), .08);\n  }\n\n  .mav-flow-segment {\n    min-width: 8px;\n    height: 100%;\n    display: flex;\n    align-items: center;\n    justify-content: center;\n    transition: width .25s ease;\n  }\n\n  .mav-flow-segment-content {\n    color: #fff;\n    font-weight: 700;\n    font-size: .8125rem;\n    white-space: nowrap;\n    text-shadow: 0 1px 1px rgba(0, 0, 0, .2);\n  }\n\n  .mav-flow-empty {\n    width: 100%;\n    color: var(--bs-secondary-color);\n    font-size: .875rem;\n    display: flex;\n    align-items: center;\n    justify-content: center;\n  }\n\n  .mav-flow-legend-card {\n    border: 1px solid var(--bs-border-color);\n    border-radius: .875rem;\n    padding: .875rem;\n    height: 100%;\n    background: var(--bs-card-bg);\n  }\n\n  .mav-flow-dot {\n    width: .75rem;\n    height: .75rem;\n    border-radius: 999px;\n    display: inline-flex;\n    flex: 0 0 .75rem;\n  }\n\n  ";
_out += "@media(max-width: 991.98px)";
_out += " {\n    .mav-flow-summary {\n      grid-template-columns: repeat(2, minmax(0, 1fr));\n    }\n\n    .mav-flow-segment-content {\n      display: none;\n    }\n  }\n\n  ";
_out += "@media(max-width: 575.98px)";
_out += " {\n    .mav-flow-summary {\n      grid-template-columns: 1fr;\n    }\n  }\n</style>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('buildstyle', _out.length);
_out += "\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/apex-charts/apex-charts.css'))));
_out += "\"";
_out += " />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables.bootstrap5.css'))));
_out += "\"";
_out += " />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-responsive-bs5/responsive.bootstrap5.css'))));
_out += "\"";
_out += " />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n  id=\"mama-africa-logistics-dashboard\"\n  class=\"row g-6\"";
_out += "\n  data-logistics-url=\"";
_out += escape(__rv_u((data.logisticsUrl || '/admin/logistics/summary')));
_out += "\"";
_out += "\n  data-sell-url=\"/app-sales-create\"\n  data-orders-url=\"/app-ecommerce-order-list\"\n  data-products-url=\"/app-ecommerce-product-list\"\n>\n  <div class=\"col-12\">\n    <div class=\"d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-4\">\n      <div>\n        <h4 class=\"mb-1\">Logistics & Operations</h4>\n        <p class=\"mb-0 text-body-secondary\">Track order flow, product movement, low stock, and operational exceptions.</p>\n      </div>\n      <div class=\"d-flex gap-3\">\n        <a href=\"/app-sales-create\" class=\"btn btn-success\" data-logistics-sell>\n          <i class=\"icon-base ti tabler-cash-register me-1\"></i> Sell / Place Order\n        </a>\n        <a href=\"/app-ecommerce-order-list\" class=\"btn btn-label-primary\" data-logistics-orders>\n          <i class=\"icon-base ti tabler-list-details me-1\"></i> Orders\n        </a>\n        <button type=\"button\" class=\"btn btn-label-secondary\" data-logistics-refresh>\n          <i class=\"icon-base ti tabler-refresh me-1\"></i> Refresh\n        </button>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"col-12\" id=\"logistics-dashboard-alert\"></div>\n\n  <!-- Card Border Shadow -->\n  <div class=\"col-lg-3 col-sm-6\">\n    <div class=\"card card-border-shadow-primary h-100\">\n      <div class=\"card-body\">\n        <div class=\"d-flex align-items-center mb-2\">\n          <div class=\"avatar me-4\">\n            <span class=\"avatar-initial rounded bg-label-primary\"><i class=\"icon-base ti tabler-truck-delivery icon-28px\"></i></span>\n          </div>\n          <h4 class=\"mb-0\" data-log-card=\"onRoute\">0</h4>\n        </div>\n        <p class=\"mb-1\">Today orders in flow</p>\n        <p class=\"mb-0\"><span class=\"text-heading fw-medium me-2\" data-log-card-trend=\"onRoute\">0 completed</span></p>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"col-lg-3 col-sm-6\">\n    <div class=\"card card-border-shadow-warning h-100\">\n      <div class=\"card-body\">\n        <div class=\"d-flex align-items-center mb-2\">\n          <div class=\"avatar me-4\">\n            <span class=\"avatar-initial rounded bg-label-warning\"><i class=\"icon-base ti tabler-alert-triangle icon-28px\"></i></span>\n          </div>\n          <h4 class=\"mb-0\" data-log-card=\"exceptions\">0</h4>\n        </div>\n        <p class=\"mb-1\">Operational warnings</p>\n        <p class=\"mb-0\"><span class=\"text-heading fw-medium me-2\" data-log-card-trend=\"exceptions\">No active warnings</span></p>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"col-lg-3 col-sm-6\">\n    <div class=\"card card-border-shadow-danger h-100\">\n      <div class=\"card-body\">\n        <div class=\"d-flex align-items-center mb-2\">\n          <div class=\"avatar me-4\">\n            <span class=\"avatar-initial rounded bg-label-danger\"><i class=\"icon-base ti tabler-package-off icon-28px\"></i></span>\n          </div>\n          <h4 class=\"mb-0\" data-log-card=\"deviated\">0</h4>\n        </div>\n        <p class=\"mb-1\">Low-stock products</p>\n        <p class=\"mb-0\"><span class=\"text-heading fw-medium me-2\" data-log-card-trend=\"deviated\">0 out of stock</span></p>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"col-lg-3 col-sm-6\">\n    <div class=\"card card-border-shadow-info h-100\">\n      <div class=\"card-body\">\n        <div class=\"d-flex align-items-center mb-2\">\n          <div class=\"avatar me-4\">\n            <span class=\"avatar-initial rounded bg-label-info\"><i class=\"icon-base ti tabler-clock icon-28px\"></i></span>\n          </div>\n          <h4 class=\"mb-0\" data-log-card=\"late\">0</h4>\n        </div>\n        <p class=\"mb-1\">Late open orders</p>\n        <p class=\"mb-0\"><span class=\"text-heading fw-medium me-2\" data-log-card-trend=\"late\">No late orders</span></p>\n      </div>\n    </div>\n  </div>\n  <!--/ Card Border Shadow -->\n\n  <!-- Order Flow Overview -->\n  <div class=\"col-xxl-6\">\n    <div class=\"card h-100 mav-order-flow-card\">\n      <div class=\"card-header d-flex flex-column flex-sm-row align-items-start align-items-sm-center justify-content-between gap-2\">\n        <div class=\"card-title mb-0\">\n          <h5 class=\"m-0 me-2\">Order Flow Overview</h5>\n          <small class=\"text-body-secondary\">Live status mix for today’s POS operations</small>\n        </div>\n        <span class=\"badge bg-label-primary\" id=\"logistics-overview-total\">0 orders today</span>\n      </div>\n      <div class=\"card-body\">\n        <div class=\"mav-flow-summary mb-4\" id=\"logistics-overview-labels\"></div>\n\n        <div class=\"mav-flow-progress-shell mb-4\">\n          <div class=\"mav-flow-progress\" id=\"logistics-overview-progress\">\n            <div class=\"mav-flow-empty\">Loading order flow…</div>\n          </div>\n        </div>\n\n        <div class=\"row g-3\" id=\"logistics-overview-legend\"></div>\n      </div>\n    </div>\n  </div>\n\n  <!-- Shipment statistics -->\n  <div class=\"col-xxl-6\">\n    <div class=\"card h-100\">\n      <div class=\"card-header d-flex align-items-center justify-content-between\">\n        <div class=\"card-title mb-0\">\n          <h5 class=\"m-0 me-2\">Order Flow Statistics</h5>\n          <small class=\"text-body-secondary\">Orders and completed sales over the last 10 days</small>\n        </div>\n      </div>\n      <div class=\"card-body\">\n        <div id=\"shipmentStatisticsChart\"></div>\n      </div>\n    </div>\n  </div>\n\n  <!-- Business numbers -->\n  <div class=\"col-lg-4 col-sm-6\">\n    <div class=\"card h-100\">\n      <div class=\"card-body\">\n        <div class=\"d-flex align-items-center mb-3\">\n          <span class=\"avatar-initial rounded bg-label-success me-3\"><i class=\"icon-base ti tabler-cash icon-28px\"></i></span>\n          <div>\n            <h5 class=\"mb-0\" data-log-card=\"todayRevenue\">RWF 0</h5>\n            <small class=\"text-body-secondary\">Today revenue</small>\n          </div>\n        </div>\n        <a href=\"/app-ecommerce-order-list\" class=\"btn btn-sm btn-label-success\" data-logistics-orders>View orders</a>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"col-lg-4 col-sm-6\">\n    <div class=\"card h-100\">\n      <div class=\"card-body\">\n        <div class=\"d-flex align-items-center mb-3\">\n          <span class=\"avatar-initial rounded bg-label-primary me-3\"><i class=\"icon-base ti tabler-packages icon-28px\"></i></span>\n          <div>\n            <h5 class=\"mb-0\" data-log-card=\"inventoryValue\">RWF 0</h5>\n            <small class=\"text-body-secondary\">Inventory value</small>\n          </div>\n        </div>\n        <a href=\"/app-ecommerce-product-list\" class=\"btn btn-sm btn-label-primary\" data-logistics-products>View products</a>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"col-lg-4 col-sm-6\">\n    <div class=\"card h-100\">\n      <div class=\"card-body\">\n        <div class=\"d-flex align-items-center mb-3\">\n          <span class=\"avatar-initial rounded bg-label-warning me-3\"><i class=\"icon-base ti tabler-credit-card-pay icon-28px\"></i></span>\n          <div>\n            <h5 class=\"mb-0\" data-log-card=\"balanceDue\">RWF 0</h5>\n            <small class=\"text-body-secondary\">Balance due</small>\n          </div>\n        </div>\n        <a href=\"/app-ecommerce-order-list\" class=\"btn btn-sm btn-label-warning\" data-logistics-orders>Follow up</a>\n      </div>\n    </div>\n  </div>\n\n  <!-- Exceptions chart -->\n  <div class=\"col-xxl-4 col-lg-6\">\n    <div class=\"card h-100\">\n      <div class=\"card-header\">\n        <h5 class=\"mb-0\">Operational Exceptions</h5>\n        <small class=\"text-body-secondary\">Stock, payment, and order-flow warnings</small>\n      </div>\n      <div class=\"card-body\">\n        <div id=\"deliveryExceptionsChart\"></div>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"col-xxl-4 col-lg-6\">\n    <div class=\"card h-100\">\n      <div class=\"card-header\">\n        <h5 class=\"mb-0\">Order Types</h5>\n        <small class=\"text-body-secondary\">POS, table, takeaway, and delivery split</small>\n      </div>\n      <div class=\"card-body\">\n        <div id=\"orderTypeChart\"></div>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"col-xxl-4 col-lg-6\">\n    <div class=\"card h-100\">\n      <div class=\"card-header\">\n        <h5 class=\"mb-0\">Product Movement</h5>\n        <small class=\"text-body-secondary\">Fastest moving products in recent orders</small>\n      </div>\n      <div class=\"card-body\">\n        <ul class=\"p-0 m-0 list-unstyled\" id=\"logistics-product-movement-list\"></ul>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"col-xl-6 col-lg-6\">\n    <div class=\"card h-100\">\n      <div class=\"card-header\">\n        <h5 class=\"mb-0\">Low Stock Watchlist</h5>\n        <small class=\"text-body-secondary\">Products that need restocking soon</small>\n      </div>\n      <div class=\"card-body\">\n        <ul class=\"p-0 m-0 list-unstyled\" id=\"logistics-low-stock-list\"></ul>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"col-xl-6 col-lg-6\">\n    <div class=\"card h-100\">\n      <div class=\"card-header\">\n        <h5 class=\"mb-0\">Operations Timeline</h5>\n        <small class=\"text-body-secondary\">Recent orders and stock alerts</small>\n      </div>\n      <div class=\"card-body\">\n        <ul class=\"timeline mb-0\" id=\"logistics-timeline\"></ul>\n      </div>\n    </div>\n  </div>\n\n  <!-- On route orders Table -->\n  <div class=\"col-12 order-5\">\n    <div class=\"card\">\n      <div class=\"card-header d-flex align-items-center justify-content-between\">\n        <div class=\"card-title mb-0\">\n          <h5 class=\"m-0 me-2\">Live Order Routes</h5>\n          <small class=\"text-body-secondary\">Recent orders mapped into logistics flow</small>\n        </div>\n        <button type=\"button\" class=\"btn btn-sm btn-label-secondary\" data-logistics-refresh>\n          <i class=\"icon-base ti tabler-refresh me-1\"></i> Refresh\n        </button>\n      </div>\n      <div class=\"card-datatable border-top\">\n        <table class=\"dt-route-vehicles table\">\n          <thead>\n            <tr>\n              <th></th>\n              <th></th>\n              <th>Order</th>\n              <th>Starting point</th>\n              <th>Destination</th>\n              <th>Warnings</th>\n              <th class=\"w-20\">Progress</th>\n            </tr>\n          </thead>\n        </table>\n      </div>\n    </div>\n  </div>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/apex-charts/apexcharts.js'))));
_out += "\"";
_out += "></script>\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables-bootstrap5.js'))));
_out += "\"";
_out += "></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-logistics-dashboard.js'))));
_out += "?v=rawnode-logistics-2";
_out += "\"";
_out += "></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('buildscript', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
