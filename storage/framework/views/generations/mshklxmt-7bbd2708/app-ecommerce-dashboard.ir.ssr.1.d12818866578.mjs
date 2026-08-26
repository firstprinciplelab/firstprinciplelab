'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "app-ecommerce-dashboard",
  "file": "app-ecommerce-dashboard.rnv",
  "hash": "d128188665782e7a822aa1210c10a0e097bae2682c0afab2d9bad13cfe41e1b9",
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
    "bindings": [
      {
        "id": 2,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 3,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      }
    ]
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
data.$sys.setExtends('layouts.app');
_out += "\n\n";
data.$sys.startSection('title', 'Kanban | Mama Africa VIP', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n   <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/apex-charts/apex-charts.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n    class=\"container-xxl flex-grow-1 container-p-y\"\n    id=\"mama-africa-dashboard\"";
_out += "\n    data-dashboard-url=\"";
_out += escape(__rv_u((data.dashboardUrl || '/admin/dashboard/summary')));
_out += "\"";
_out += "\n    data-sell-url=\"/app-sales-create\"\n    data-orders-url=\"/app-ecommerce-order-list\"\n    data-products-url=\"/app-ecommerce-product-list\"\n>\n    <div class=\"d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-6 gap-3\">\n        <div>\n            <h4 class=\"mb-1\">Mama Africa VIP Dashboard</h4>\n            <p class=\"mb-0 text-body-secondary\">Live sales, stock, orders, and team activity.</p>\n        </div>\n        <div class=\"d-flex flex-wrap gap-3\">\n            <a href=\"/app-sales-create\" class=\"btn btn-success\">\n                <i class=\"icon-base ti tabler-cash-register me-1\"></i> Sell / Place Order\n            </a>\n            <a href=\"/app-ecommerce-product-add\" class=\"btn btn-primary\">\n                <i class=\"icon-base ti tabler-plus me-1\"></i> Add Product\n            </a>\n            <button type=\"button\" class=\"btn btn-label-secondary\" id=\"dashboard-refresh-btn\">\n                <i class=\"icon-base ti tabler-refresh me-1\"></i> Refresh\n            </button>\n        </div>\n    </div>\n\n    <div id=\"dashboard-alert\" class=\"mb-4\"></div>\n\n    <div class=\"row g-6\">\n        <div class=\"col-xl-4 col-md-6\">\n            <div class=\"card h-100 overflow-hidden\">\n                <div class=\"d-flex align-items-end row\">\n                    <div class=\"col-7\">\n                        <div class=\"card-body text-nowrap\">\n                            ";
if ((((data.auth && data.auth.check === true) || (data.__auth && data.__auth.check === true) || !!data.user || !!data.$user) || ((typeof data.auth_check === "function") && await data.auth_check()) || ((typeof data.authCheck === "function") && await data.authCheck()))) {
_out += " \n                            <h5 class=\"card-title mb-0\">Murakaza neza, ";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.user.name || 'Team')));
_out += "<!--/rv:t:2-->";
_out += " 🎉</h5>\n                            role: ";
_out += "<!--rv:t:3-->";
_out += escape(__rv_u((data.user.role || 'staff')));
_out += "<!--/rv:t:3-->";
_out += "\n                            ";
}
_out += " \n\n                            <p class=\"mb-2\">Best seller this month</p>\n                            <h4 class=\"text-primary mb-1\" data-best-seller-revenue>RWF 0</h4>\n                            <p class=\"mb-3 text-body-secondary\" data-best-seller-name>No sales yet</p>\n                            <a href=\"/app-ecommerce-order-list\" class=\"btn btn-primary\">View Orders</a>\n                        </div>\n                    </div>\n                    <div class=\"col-5 text-center text-sm-left\">\n                        <div class=\"card-body pb-0 px-0 px-md-4\">\n                            <img";
_out += " src=\"";
_out += escape(__rv_u((data.asset('img/illustrations/card-advance-sale.png'))));
_out += "\"";
_out += " height=\"140\" alt=\"view sales\" />\n                        </div>\n                    </div>\n                </div>\n            </div>\n        </div>\n\n        <div class=\"col-xl-8 col-md-6\">\n            <div class=\"card h-100\">\n                <div class=\"card-header d-flex justify-content-between align-items-center\">\n                    <div>\n                        <h5 class=\"card-title mb-0\">Today & Store Statistics</h5>\n                        <small class=\"text-body-secondary\" data-dashboard-updated>Loading...</small>\n                    </div>\n                    <span class=\"badge bg-label-success\">Live</span>\n                </div>\n                <div class=\"card-body d-flex align-items-end\">\n                    <div class=\"w-100\">\n                        <div class=\"row gy-4\">\n                            <div class=\"col-md-3 col-6\">\n                                <div class=\"d-flex align-items-center\">\n                                    <div class=\"badge rounded bg-label-primary me-4 p-2\">\n                                        <i class=\"icon-base ti tabler-currency-franc icon-lg\"></i>\n                                    </div>\n                                    <div class=\"card-info\">\n                                        <h5 class=\"mb-0\" data-stat=\"todayRevenue\">RWF 0</h5>\n                                        <small>Today Revenue</small>\n                                    </div>\n                                </div>\n                            </div>\n                            <div class=\"col-md-3 col-6\">\n                                <div class=\"d-flex align-items-center\">\n                                    <div class=\"badge rounded bg-label-info me-4 p-2\">\n                                        <i class=\"icon-base ti tabler-receipt icon-lg\"></i>\n                                    </div>\n                                    <div class=\"card-info\">\n                                        <h5 class=\"mb-0\" data-stat=\"todayOrders\">0</h5>\n                                        <small>Today Orders</small>\n                                    </div>\n                                </div>\n                            </div>\n                            <div class=\"col-md-3 col-6\">\n                                <div class=\"d-flex align-items-center\">\n                                    <div class=\"badge rounded bg-label-danger me-4 p-2\">\n                                        <i class=\"icon-base ti tabler-shopping-cart icon-lg\"></i>\n                                    </div>\n                                    <div class=\"card-info\">\n                                        <h5 class=\"mb-0\" data-stat=\"products\">0</h5>\n                                        <small>Products</small>\n                                    </div>\n                                </div>\n                            </div>\n                            <div class=\"col-md-3 col-6\">\n                                <div class=\"d-flex align-items-center\">\n                                    <div class=\"badge rounded bg-label-success me-4 p-2\">\n                                        <i class=\"icon-base ti tabler-users icon-lg\"></i>\n                                    </div>\n                                    <div class=\"card-info\">\n                                        <h5 class=\"mb-0\" data-stat=\"users\">0</h5>\n                                        <small>Users</small>\n                                    </div>\n                                </div>\n                            </div>\n                        </div>\n                    </div>\n                </div>\n            </div>\n        </div>\n\n        <div class=\"col-xxl-3 col-sm-6\">\n            <div class=\"card h-100\">\n                <div class=\"card-body\">\n                    <div class=\"d-flex justify-content-between align-items-start mb-3\">\n                        <div class=\"avatar\">\n                            <div class=\"avatar-initial bg-label-success rounded\">\n                                <i class=\"icon-base ti tabler-calendar-dollar icon-lg\"></i>\n                            </div>\n                        </div>\n                        <span class=\"badge bg-label-success\" data-change=\"monthRevenue\">0%</span>\n                    </div>\n                    <h4 class=\"mb-1\" data-stat=\"monthRevenue\">RWF 0</h4>\n                    <p class=\"mb-0\">Month Revenue</p>\n                    <small class=\"text-body-secondary\">Compared to previous month</small>\n                </div>\n            </div>\n        </div>\n\n        <div class=\"col-xxl-3 col-sm-6\">\n            <div class=\"card h-100\">\n                <div class=\"card-body\">\n                    <div class=\"d-flex justify-content-between align-items-start mb-3\">\n                        <div class=\"avatar\">\n                            <div class=\"avatar-initial bg-label-primary rounded\">\n                                <i class=\"icon-base ti tabler-shopping-bag icon-lg\"></i>\n                            </div>\n                        </div>\n                        <span class=\"badge bg-label-primary\" data-change=\"monthOrders\">0%</span>\n                    </div>\n                    <h4 class=\"mb-1\" data-stat=\"monthOrders\">0</h4>\n                    <p class=\"mb-0\">Month Orders</p>\n                    <small class=\"text-body-secondary\">Completed/open sales</small>\n                </div>\n            </div>\n        </div>\n\n        <div class=\"col-xxl-3 col-sm-6\">\n            <div class=\"card h-100\">\n                <div class=\"card-body\">\n                    <div class=\"d-flex justify-content-between align-items-start mb-3\">\n                        <div class=\"avatar\">\n                            <div class=\"avatar-initial bg-label-warning rounded\">\n                                <i class=\"icon-base ti tabler-alert-triangle icon-lg\"></i>\n                            </div>\n                        </div>\n                        <a href=\"/app-ecommerce-product-list\" class=\"small\">View</a>\n                    </div>\n                    <h4 class=\"mb-1\" data-stat=\"lowStock\">0</h4>\n                    <p class=\"mb-0\">Low Stock Items</p>\n                    <small class=\"text-body-secondary\">Needs restock soon</small>\n                </div>\n            </div>\n        </div>\n\n        <div class=\"col-xxl-3 col-sm-6\">\n            <div class=\"card h-100\">\n                <div class=\"card-body\">\n                    <div class=\"d-flex justify-content-between align-items-start mb-3\">\n                        <div class=\"avatar\">\n                            <div class=\"avatar-initial bg-label-danger rounded\">\n                                <i class=\"icon-base ti tabler-wallet-off icon-lg\"></i>\n                            </div>\n                        </div>\n                        <a href=\"/app-ecommerce-order-list\" class=\"small\">Collect</a>\n                    </div>\n                    <h4 class=\"mb-1\" data-stat=\"balanceDue\">RWF 0</h4>\n                    <p class=\"mb-0\">Balance Due</p>\n                    <small class=\"text-body-secondary\"><span data-stat=\"unpaidOrders\">0</span> orders with balance</small>\n                </div>\n            </div>\n        </div>\n\n        <div class=\"col-xxl-8\">\n            <div class=\"card h-100\">\n                <div class=\"card-header d-flex justify-content-between align-items-center\">\n                    <div>\n                        <h5 class=\"card-title mb-0\">Revenue Report</h5>\n                        <small class=\"text-body-secondary\">Last 12 months</small>\n                    </div>\n                    <a href=\"/app-ecommerce-order-list\" class=\"btn btn-sm btn-label-primary\">Orders</a>\n                </div>\n                <div class=\"card-body\">\n                    <div id=\"dashboardRevenueChart\" style=\"min-height: 320px;\"></div>\n                </div>\n            </div>\n        </div>\n\n        <div class=\"col-xxl-4 col-md-6\">\n            <div class=\"card h-100\">\n                <div class=\"card-header d-flex justify-content-between align-items-center\">\n                    <div>\n                        <h5 class=\"card-title mb-0\">Payment Methods</h5>\n                        <small class=\"text-body-secondary\">This month</small>\n                    </div>\n                </div>\n                <div class=\"card-body\">\n                    <div id=\"dashboardPaymentChart\" style=\"min-height: 280px;\"></div>\n                    <div id=\"payment-method-list\" class=\"mt-3\"></div>\n                </div>\n            </div>\n        </div>\n\n        <div class=\"col-xxl-4 col-md-6\">\n            <div class=\"card h-100\">\n                <div class=\"card-header\">\n                    <h5 class=\"card-title mb-0\">Daily Sales</h5>\n                    <small class=\"text-body-secondary\">Last 7 days</small>\n                </div>\n                <div class=\"card-body\">\n                    <div id=\"dashboardDailyChart\" style=\"min-height: 260px;\"></div>\n                </div>\n            </div>\n        </div>\n\n        <div class=\"col-xxl-4 col-md-6\">\n            <div class=\"card h-100\">\n                <div class=\"card-header d-flex justify-content-between align-items-center\">\n                    <div>\n                        <h5 class=\"card-title mb-0\">Top Products</h5>\n                        <small class=\"text-body-secondary\">By revenue this month</small>\n                    </div>\n                    <a href=\"/app-ecommerce-product-list\" class=\"small\">All products</a>\n                </div>\n                <div class=\"card-body\">\n                    <ul class=\"p-0 m-0\" id=\"top-products-list\">\n                        <li class=\"text-body-secondary\">Loading...</li>\n                    </ul>\n                </div>\n            </div>\n        </div>\n\n        <div class=\"col-xxl-4 col-md-6\">\n            <div class=\"card h-100\">\n                <div class=\"card-header d-flex justify-content-between align-items-center\">\n                    <div>\n                        <h5 class=\"card-title mb-0\">Low Stock</h5>\n                        <small class=\"text-body-secondary\">Inventory watchlist</small>\n                    </div>\n                    <a href=\"/app-ecommerce-product-list\" class=\"small\">Restock</a>\n                </div>\n                <div class=\"card-body\">\n                    <ul class=\"p-0 m-0\" id=\"low-stock-list\">\n                        <li class=\"text-body-secondary\">Loading...</li>\n                    </ul>\n                </div>\n            </div>\n        </div>\n\n        <div class=\"col-12\">\n            <div class=\"card\">\n                <div class=\"card-header d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-3\">\n                    <div>\n                        <h5 class=\"card-title mb-0\">Recent Orders</h5>\n                        <small class=\"text-body-secondary\">Latest recorded sales</small>\n                    </div>\n                    <div class=\"d-flex gap-2\">\n                        <a href=\"/app-sales-create\" class=\"btn btn-sm btn-success\">\n                            <i class=\"icon-base ti tabler-cash-register me-1\"></i> Sell\n                        </a>\n                        <a href=\"/app-ecommerce-order-list\" class=\"btn btn-sm btn-label-primary\">View All</a>\n                    </div>\n                </div>\n                <div class=\"table-responsive text-nowrap\">\n                    <table class=\"table table-hover\">\n                        <thead>\n                            <tr>\n                                <th>Order</th>\n                                <th>Customer / Table</th>\n                                <th>Payment</th>\n                                <th>Status</th>\n                                <th>Total</th>\n                                <th>Date</th>\n                                <th class=\"text-end\">Action</th>\n                            </tr>\n                        </thead>\n                        <tbody id=\"recent-orders-body\">\n                            <tr><td colspan=\"7\" class=\"text-center text-body-secondary py-5\">Loading orders...</td></tr>\n                        </tbody>\n                    </table>\n                </div>\n            </div>\n        </div>\n    </div>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<!-- Vendors JS -->\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/apex-charts/apexcharts.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n  <!-- Page JS -->\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-ecommerce-dashboard.js'))));
_out += "?v=rawnode-dashboard-1";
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
