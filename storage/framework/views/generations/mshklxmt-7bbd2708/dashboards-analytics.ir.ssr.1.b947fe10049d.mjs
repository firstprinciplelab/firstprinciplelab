'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "dashboards-analytics",
  "file": "dashboards-analytics.rnv",
  "hash": "b947fe10049d21635a2440875754d6d8f66a87da325fdceb890a97edd6f5d6f5",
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
_out += "\nAnalytics\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " data-rn-head  />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/apex-charts/apex-charts.css'))));
_out += "\"";
_out += " data-rn-head  />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/swiper/swiper.css'))));
_out += "\"";
_out += " data-rn-head  />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/css/pages/cards-advance.css'))));
_out += "\"";
_out += " data-rn-head  />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n  class=\"container-xxl flex-grow-1 container-p-y\"\n  id=\"mama-africa-analytics-dashboard\"\n  data-analytics-url=\"/admin/analytics/summary\"\n  data-sell-url=\"/app-sales-create\"\n  data-orders-url=\"/app-ecommerce-order-list\"\n  data-products-url=\"/app-ecommerce-product-list\"\n  data-categories-url=\"/app-ecommerce-category-list\"\n>\n  <div id=\"analytics-dashboard-alert\"></div>\n\n  <div class=\"d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-6 row-gap-4\">\n    <div>\n      <h4 class=\"mb-1\">Mama Africa Analytics</h4>\n      <p class=\"mb-0 text-muted\">Sales performance, product velocity, inventory risk, employee activity, and payment analytics.</p>\n    </div>\n    <div class=\"d-flex flex-wrap gap-3\">\n      <a href=\"/app-sales-create\" class=\"btn btn-success\">\n        <i class=\"icon-base ti tabler-cash-register me-1\"></i> Sell / Place Order\n      </a>\n      <a href=\"/app-ecommerce-order-list\" class=\"btn btn-label-primary\">\n        <i class=\"icon-base ti tabler-receipt me-1\"></i> Orders\n      </a>\n      <button type=\"button\" class=\"btn btn-label-secondary\" id=\"btn-refresh-analytics\">\n        <i class=\"icon-base ti tabler-refresh me-1\"></i> Refresh\n      </button>\n    </div>\n  </div>\n\n  <div class=\"row g-6 mb-6\">\n    <div class=\"col-xl-3 col-md-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-body\">\n          <div class=\"d-flex justify-content-between align-items-start\">\n            <div>\n              <p class=\"mb-1 text-muted\">Today Revenue</p>\n              <h4 class=\"mb-1\" data-card=\"todayRevenue\">RWF 0</h4>\n              <small data-card-change=\"todayRevenue\" class=\"text-muted\">0.0%</small>\n            </div>\n            <span class=\"avatar rounded bg-label-success\"><i class=\"icon-base ti tabler-currency-franc icon-md\"></i></span>\n          </div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-xl-3 col-md-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-body\">\n          <div class=\"d-flex justify-content-between align-items-start\">\n            <div>\n              <p class=\"mb-1 text-muted\">Today Orders</p>\n              <h4 class=\"mb-1\" data-card=\"todayOrders\">0</h4>\n              <small data-card-change=\"todayOrders\" class=\"text-muted\">0.0%</small>\n            </div>\n            <span class=\"avatar rounded bg-label-primary\"><i class=\"icon-base ti tabler-shopping-cart icon-md\"></i></span>\n          </div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-xl-3 col-md-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-body\">\n          <div class=\"d-flex justify-content-between align-items-start\">\n            <div>\n              <p class=\"mb-1 text-muted\">Average Order</p>\n              <h4 class=\"mb-1\" data-card=\"avgOrderValue\">RWF 0</h4>\n              <small data-card-change=\"avgOrderValue\" class=\"text-muted\">0.0%</small>\n            </div>\n            <span class=\"avatar rounded bg-label-info\"><i class=\"icon-base ti tabler-chart-arrows-vertical icon-md\"></i></span>\n          </div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-xl-3 col-md-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-body\">\n          <div class=\"d-flex justify-content-between align-items-start\">\n            <div>\n              <p class=\"mb-1 text-muted\">Items Sold Today</p>\n              <h4 class=\"mb-1\" data-card=\"itemsSoldToday\">0</h4>\n              <small data-card-change=\"itemsSoldToday\" class=\"text-muted\">0.0%</small>\n            </div>\n            <span class=\"avatar rounded bg-label-warning\"><i class=\"icon-base ti tabler-bottle icon-md\"></i></span>\n          </div>\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"row g-6 mb-6\">\n    <div class=\"col-xl-8\">\n      <div class=\"card h-100\">\n        <div class=\"card-header d-flex align-items-center justify-content-between\">\n          <div>\n            <h5 class=\"card-title mb-0\">Revenue Analytics</h5>\n            <small class=\"text-muted\">Last 30 days revenue, orders, and balances due</small>\n          </div>\n          <span class=\"badge bg-label-primary\" id=\"analytics-generated-at\">Live</span>\n        </div>\n        <div class=\"card-body\">\n          <div id=\"analyticsRevenueTrendChart\"></div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-xl-4\">\n      <div class=\"card h-100\">\n        <div class=\"card-header\">\n          <h5 class=\"card-title mb-0\">Payment Methods</h5>\n          <small class=\"text-muted\">Revenue by payment channel</small>\n        </div>\n        <div class=\"card-body\">\n          <div id=\"analyticsPaymentMethodChart\"></div>\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"row g-6 mb-6\">\n    <div class=\"col-xl-4 col-md-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-header\">\n          <h5 class=\"card-title mb-0\">Month Snapshot</h5>\n        </div>\n        <div class=\"card-body\">\n          <div class=\"d-flex justify-content-between mb-4\">\n            <span class=\"text-muted\">Month Revenue</span>\n            <strong data-card=\"monthRevenue\">RWF 0</strong>\n          </div>\n          <div class=\"d-flex justify-content-between mb-4\">\n            <span class=\"text-muted\">Last 30 Days</span>\n            <strong data-card=\"last30Revenue\">RWF 0</strong>\n          </div>\n          <div class=\"d-flex justify-content-between mb-4\">\n            <span class=\"text-muted\">Outstanding Balance</span>\n            <strong data-card=\"balanceDue\">RWF 0</strong>\n          </div>\n          <div class=\"d-flex justify-content-between\">\n            <span class=\"text-muted\">Inventory Value</span>\n            <strong data-card=\"inventoryValue\">RWF 0</strong>\n          </div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-xl-4 col-md-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-header\">\n          <h5 class=\"card-title mb-0\">Order Status</h5>\n        </div>\n        <div class=\"card-body\">\n          <div id=\"analyticsOrderStatusChart\"></div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-xl-4 col-md-12\">\n      <div class=\"card h-100\">\n        <div class=\"card-header\">\n          <h5 class=\"card-title mb-0\">Operational Health</h5>\n        </div>\n        <div class=\"card-body\">\n          <div class=\"row g-4\">\n            <div class=\"col-6\">\n              <div class=\"border rounded p-3 h-100\">\n                <small class=\"text-muted\">Active Products</small>\n                <h5 class=\"mb-0\" data-card=\"activeProducts\">0</h5>\n              </div>\n            </div>\n            <div class=\"col-6\">\n              <div class=\"border rounded p-3 h-100\">\n                <small class=\"text-muted\">Low Stock</small>\n                <h5 class=\"mb-0\" data-card=\"lowStock\">0</h5>\n              </div>\n            </div>\n            <div class=\"col-6\">\n              <div class=\"border rounded p-3 h-100\">\n                <small class=\"text-muted\">Out of Stock</small>\n                <h5 class=\"mb-0\" data-card=\"outOfStock\">0</h5>\n              </div>\n            </div>\n            <div class=\"col-6\">\n              <div class=\"border rounded p-3 h-100\">\n                <small class=\"text-muted\">Active Users</small>\n                <h5 class=\"mb-0\" data-card=\"activeUsers\">0</h5>\n              </div>\n            </div>\n          </div>\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"row g-6 mb-6\">\n    <div class=\"col-xl-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-header\">\n          <h5 class=\"card-title mb-0\">Monthly Revenue Trend</h5>\n        </div>\n        <div class=\"card-body\">\n          <div id=\"analyticsMonthlyRevenueChart\"></div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-xl-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-header\">\n          <h5 class=\"card-title mb-0\">Orders by Hour</h5>\n          <small class=\"text-muted\">Last 30 days</small>\n        </div>\n        <div class=\"card-body\">\n          <div id=\"analyticsHourlyOrdersChart\"></div>\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"row g-6 mb-6\">\n    <div class=\"col-xl-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-header d-flex justify-content-between align-items-center\">\n          <div>\n            <h5 class=\"card-title mb-0\">Top Products</h5>\n            <small class=\"text-muted\">Best sellers by revenue</small>\n          </div>\n          <a href=\"/app-ecommerce-product-list\" class=\"btn btn-sm btn-label-primary\">Products</a>\n        </div>\n        <div class=\"table-responsive\">\n          <table class=\"table table-sm\">\n            <thead>\n              <tr>\n                <th>Product</th>\n                <th class=\"text-end\">Units</th>\n                <th class=\"text-end\">Revenue</th>\n              </tr>\n            </thead>\n            <tbody id=\"analytics-top-products-body\">\n              <tr><td colspan=\"3\" class=\"text-muted text-center py-5\">Loading...</td></tr>\n            </tbody>\n          </table>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-xl-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-header d-flex justify-content-between align-items-center\">\n          <div>\n            <h5 class=\"card-title mb-0\">Category Revenue</h5>\n            <small class=\"text-muted\">Sales by product category</small>\n          </div>\n          <a href=\"/app-ecommerce-category-list\" class=\"btn btn-sm btn-label-primary\">Categories</a>\n        </div>\n        <div class=\"table-responsive\">\n          <table class=\"table table-sm\">\n            <thead>\n              <tr>\n                <th>Category</th>\n                <th class=\"text-end\">Products</th>\n                <th class=\"text-end\">Revenue</th>\n              </tr>\n            </thead>\n            <tbody id=\"analytics-top-categories-body\">\n              <tr><td colspan=\"3\" class=\"text-muted text-center py-5\">Loading...</td></tr>\n            </tbody>\n          </table>\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"row g-6 mb-6\">\n    <div class=\"col-xl-4\">\n      <div class=\"card h-100\">\n        <div class=\"card-header\">\n          <h5 class=\"card-title mb-0\">Low Stock Watchlist</h5>\n        </div>\n        <div class=\"list-group list-group-flush\" id=\"analytics-low-stock-list\">\n          <div class=\"list-group-item text-muted text-center py-5\">Loading...</div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-xl-4\">\n      <div class=\"card h-100\">\n        <div class=\"card-header\">\n          <h5 class=\"card-title mb-0\">Employee Performance</h5>\n        </div>\n        <div class=\"list-group list-group-flush\" id=\"analytics-employee-list\">\n          <div class=\"list-group-item text-muted text-center py-5\">Loading...</div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-xl-4\">\n      <div class=\"card h-100\">\n        <div class=\"card-header\">\n          <h5 class=\"card-title mb-0\">Analytics Insights</h5>\n        </div>\n        <div class=\"list-group list-group-flush\" id=\"analytics-insights-list\">\n          <div class=\"list-group-item text-muted text-center py-5\">Loading...</div>\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"card\">\n    <div class=\"card-header d-flex justify-content-between align-items-center\">\n      <div>\n        <h5 class=\"card-title mb-0\">Recent Orders</h5>\n        <small class=\"text-muted\">Latest recorded sales</small>\n      </div>\n      <a href=\"/app-ecommerce-order-list\" class=\"btn btn-sm btn-label-primary\">View All</a>\n    </div>\n    <div class=\"table-responsive\">\n      <table class=\"table\">\n        <thead>\n          <tr>\n            <th>Order</th>\n            <th>Customer</th>\n            <th>Employee</th>\n            <th>Payment</th>\n            <th class=\"text-end\">Total</th>\n            <th>Status</th>\n          </tr>\n        </thead>\n        <tbody id=\"analytics-recent-orders-body\">\n          <tr><td colspan=\"6\" class=\"text-muted text-center py-5\">Loading...</td></tr>\n        </tbody>\n      </table>\n    </div>\n  </div>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<!-- Vendors JS -->\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/apex-charts/apexcharts.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/swiper/swiper.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n  <!-- Page JS -->\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/dashboards-analytics.js'))));
_out += "?v=rawnode-analytics-1";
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
