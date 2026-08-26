'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "dashboards-crm copy 3",
  "file": "dashboards-crm copy 3.rnv",
  "hash": "97bc6810fb1bb73ab8f2cb5b50fb07a0f06b58b6d88142d1e88670742f484f83",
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
data.$sys.startSection('title', 'CRM Dashboard | Mama Africa VIP', _out.length);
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
_out += " />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('buildstyle', _out.length);
_out += "\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/apex-charts/apex-charts.css'))));
_out += "\"";
_out += " />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n  class=\"container-xxl flex-grow-1 container-p-y\"\n  id=\"mama-africa-crm-dashboard\"\n  data-crm-url=\"/admin/crm/summary\"\n  data-sell-url=\"/app-sales-create\"\n  data-orders-url=\"/app-ecommerce-order-list\"\n  data-users-url=\"/app-user-list\"\n  data-products-url=\"/app-ecommerce-product-list\"\n>\n  <div class=\"d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-6 row-gap-4\">\n    <div>\n      <h4 class=\"mb-1\">CRM Dashboard</h4>\n      <p class=\"mb-0 text-body-secondary\">Customer activity, employee performance, balances due, and sales relationship insights.</p>\n      <small class=\"text-body-secondary\" data-crm-updated>Loading live CRM data...</small>\n    </div>\n    <div class=\"d-flex gap-3 flex-wrap\">\n      <a href=\"/app-sales-create\" class=\"btn btn-success\">\n        <i class=\"icon-base ti tabler-cash-register me-1\"></i> Sell / Place Order\n      </a>\n      <a href=\"/app-ecommerce-order-list\" class=\"btn btn-label-primary\">\n        <i class=\"icon-base ti tabler-list-details me-1\"></i> Orders\n      </a>\n      <button type=\"button\" class=\"btn btn-label-secondary\" id=\"btn-refresh-crm\">\n        <i class=\"icon-base ti tabler-refresh me-1\"></i> Refresh\n      </button>\n    </div>\n  </div>\n\n  <div id=\"crm-dashboard-alert\"></div>\n\n  <div class=\"row g-6 mb-6\">\n    <div class=\"col-xl-3 col-sm-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-body\">\n          <div class=\"d-flex justify-content-between align-items-start\">\n            <div>\n              <p class=\"mb-1 text-body-secondary\">Today Revenue</p>\n              <h4 class=\"mb-1\" data-crm-stat=\"todayRevenue\">RWF 0</h4>\n              <small data-crm-change=\"todayRevenue\" class=\"badge bg-label-secondary\">0%</small>\n            </div>\n            <span class=\"avatar-initial rounded bg-label-success p-3\">\n              <i class=\"icon-base ti tabler-currency-franc icon-28px\"></i>\n            </span>\n          </div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-xl-3 col-sm-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-body\">\n          <div class=\"d-flex justify-content-between align-items-start\">\n            <div>\n              <p class=\"mb-1 text-body-secondary\">Known Customers</p>\n              <h4 class=\"mb-1\" data-crm-stat=\"customers\">0</h4>\n              <small data-crm-change=\"customers\" class=\"badge bg-label-secondary\">0%</small>\n            </div>\n            <span class=\"avatar-initial rounded bg-label-primary p-3\">\n              <i class=\"icon-base ti tabler-users icon-28px\"></i>\n            </span>\n          </div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-xl-3 col-sm-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-body\">\n          <div class=\"d-flex justify-content-between align-items-start\">\n            <div>\n              <p class=\"mb-1 text-body-secondary\">Repeat Rate</p>\n              <h4 class=\"mb-1\" data-crm-stat=\"repeatRate\">0%</h4>\n              <small class=\"text-body-secondary\"><span data-crm-stat=\"repeatCustomers\">0</span> repeat customers</small>\n            </div>\n            <span class=\"avatar-initial rounded bg-label-info p-3\">\n              <i class=\"icon-base ti tabler-repeat icon-28px\"></i>\n            </span>\n          </div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-xl-3 col-sm-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-body\">\n          <div class=\"d-flex justify-content-between align-items-start\">\n            <div>\n              <p class=\"mb-1 text-body-secondary\">Balance Due</p>\n              <h4 class=\"mb-1\" data-crm-stat=\"balanceDue\">RWF 0</h4>\n              <small class=\"text-body-secondary\"><span data-crm-stat=\"balanceDueCustomers\">0</span> customers</small>\n            </div>\n            <span class=\"avatar-initial rounded bg-label-warning p-3\">\n              <i class=\"icon-base ti tabler-receipt-refund icon-28px\"></i>\n            </span>\n          </div>\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"row g-6 mb-6\">\n    <div class=\"col-xl-8\">\n      <div class=\"card h-100\">\n        <div class=\"card-header d-flex justify-content-between align-items-center\">\n          <div>\n            <h5 class=\"mb-1\">Revenue & Customer Growth</h5>\n            <p class=\"mb-0 text-body-secondary\">Last 12 months from real orders</p>\n          </div>\n          <span class=\"badge bg-label-primary\" data-crm-stat=\"monthRevenue\">RWF 0</span>\n        </div>\n        <div class=\"card-body\">\n          <div id=\"crmRevenueTrend\"></div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-xl-4\">\n      <div class=\"card h-100\">\n        <div class=\"card-header\">\n          <h5 class=\"mb-1\">Customer Segments</h5>\n          <p class=\"mb-0 text-body-secondary\">Repeat, one-time, balances, and walk-ins</p>\n        </div>\n        <div class=\"card-body\">\n          <div id=\"crmCustomerSegments\"></div>\n          <div class=\"mt-4\" id=\"crm-segment-legend\"></div>\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"row g-6 mb-6\">\n    <div class=\"col-xl-4 col-md-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-header\">\n          <h5 class=\"mb-1\">Orders Last 7 Days</h5>\n          <p class=\"mb-0 text-body-secondary\">Daily order activity</p>\n        </div>\n        <div class=\"card-body\">\n          <div id=\"crmOrdersLastWeek\"></div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-xl-4 col-md-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-header\">\n          <h5 class=\"mb-1\">Today by Hour</h5>\n          <p class=\"mb-0 text-body-secondary\">When sales happen today</p>\n        </div>\n        <div class=\"card-body\">\n          <div id=\"crmHourlyOrders\"></div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-xl-4\">\n      <div class=\"card h-100\">\n        <div class=\"card-header\">\n          <h5 class=\"mb-1\">Payment Methods</h5>\n          <p class=\"mb-0 text-body-secondary\">This month</p>\n        </div>\n        <div class=\"card-body\">\n          <div id=\"crmPaymentMethods\"></div>\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"row g-6\">\n    <div class=\"col-xl-4 col-lg-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-header d-flex justify-content-between\">\n          <div>\n            <h5 class=\"mb-1\">Top Customers</h5>\n            <p class=\"mb-0 text-body-secondary\">Highest revenue relationships</p>\n          </div>\n          <a href=\"/app-ecommerce-order-list\" class=\"btn btn-sm btn-label-primary\">Orders</a>\n        </div>\n        <div class=\"card-body\">\n          <ul class=\"list-unstyled mb-0\" id=\"crm-top-customers\"></ul>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-xl-4 col-lg-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-header d-flex justify-content-between\">\n          <div>\n            <h5 class=\"mb-1\">Employee Performance</h5>\n            <p class=\"mb-0 text-body-secondary\">Revenue by staff this month</p>\n          </div>\n          <a href=\"/app-user-list\" class=\"btn btn-sm btn-label-secondary\">Users</a>\n        </div>\n        <div class=\"card-body\">\n          <ul class=\"list-unstyled mb-0\" id=\"crm-staff-performance\"></ul>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-xl-4 col-lg-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-header d-flex justify-content-between\">\n          <div>\n            <h5 class=\"mb-1\">Balances Due</h5>\n            <p class=\"mb-0 text-body-secondary\">Follow-up opportunities</p>\n          </div>\n          <span class=\"badge bg-label-warning\" data-crm-stat=\"balanceDue\">RWF 0</span>\n        </div>\n        <div class=\"card-body\">\n          <ul class=\"list-unstyled mb-0\" id=\"crm-unpaid-orders\"></ul>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-12\">\n      <div class=\"card\">\n        <div class=\"card-header d-flex justify-content-between align-items-center\">\n          <div>\n            <h5 class=\"mb-1\">Recent CRM Activity</h5>\n            <p class=\"mb-0 text-body-secondary\">Latest orders and customer interactions</p>\n          </div>\n          <a href=\"/app-ecommerce-order-list\" class=\"btn btn-sm btn-primary\">View All Orders</a>\n        </div>\n        <div class=\"table-responsive\">\n          <table class=\"table table-hover mb-0\">\n            <thead>\n              <tr>\n                <th>Order</th>\n                <th>Customer</th>\n                <th>Employee</th>\n                <th>Payment</th>\n                <th>Total</th>\n                <th>Date</th>\n                <th class=\"text-end\">Actions</th>\n              </tr>\n            </thead>\n            <tbody id=\"crm-recent-orders-body\">\n              <tr>\n                <td colspan=\"7\" class=\"text-center text-body-secondary py-5\">Loading CRM activity...</td>\n              </tr>\n            </tbody>\n          </table>\n        </div>\n      </div>\n    </div>\n  </div>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/apex-charts/apexcharts.js'))));
_out += "\"";
_out += "></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/dashboards-crm.js'))));
_out += "?v=rawnode-crm-1";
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
