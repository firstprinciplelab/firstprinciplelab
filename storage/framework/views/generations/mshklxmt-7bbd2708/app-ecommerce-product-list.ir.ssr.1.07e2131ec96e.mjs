'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "app-ecommerce-product-list",
  "file": "app-ecommerce-product-list.rnv",
  "hash": "07e2131ec96e887c965ddabebeb5f29e0789b7e834dbd2b66068c8fbc6563cba",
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
_out += "\nProduct List\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n    <!-- Vendors CSS -->\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " data-rn-head />\n\n    <!-- endbuild -->\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables.bootstrap5.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-responsive-bs5/responsive.bootstrap5.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-buttons-bs5/buttons.bootstrap5.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n\n\n<div id=\"product-list-page\" data-products-url=\"/admin/products/datatable\" data-create-url=\"/app-ecommerce-product-add\">\n\n\n<div class=\"d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-6 row-gap-4\">\n    <div>\n        <h4 class=\"mb-1\">Products</h4>\n        <p class=\"mb-0\">Manage products, stock, and sales</p>\n    </div>\n    <div class=\"d-flex gap-3\">\n        <a href=\"/app-sales-create\" class=\"btn btn-success\">\n            <i class=\"icon-base ti tabler-cash-register me-1\"></i> Sell / Place Order\n        </a>\n        \n    </div>\n</div>\n\n<!-- Product List Widget -->\n<div class=\"card mb-6\">\n    <div class=\"card-widget-separator-wrapper\">\n        <div class=\"card-body card-widget-separator\">\n            <div class=\"row gy-4 gy-sm-1\">\n                <div class=\"col-sm-6 col-lg-3\">\n                    <div class=\"d-flex justify-content-between align-items-start card-widget-1 border-end pb-4 pb-sm-0\">\n                        <div>\n                            <p class=\"mb-1\">Total Products</p>\n                            <h4 class=\"mb-1\" id=\"products-total-count\">0</h4>\n                            <p class=\"mb-0\"><span class=\"me-2\">All active catalog records</span></p>\n                        </div>\n                        <span class=\"avatar me-sm-6\">\n                            <span class=\"avatar-initial rounded\"><i class=\"icon-base ti tabler-packages icon-28px text-heading\"></i></span>\n                        </span>\n                    </div>\n                    <hr class=\"d-none d-sm-block d-lg-none me-6\" />\n                </div>\n                <div class=\"col-sm-6 col-lg-3\">\n                    <div class=\"d-flex justify-content-between align-items-start card-widget-2 border-end pb-4 pb-sm-0\">\n                        <div>\n                            <p class=\"mb-1\">Published</p>\n                            <h4 class=\"mb-1\" id=\"products-active-count\">0</h4>\n                            <p class=\"mb-0\"><span class=\"badge bg-label-success\">Live</span></p>\n                        </div>\n                        <span class=\"avatar p-2 me-lg-6\">\n                            <span class=\"avatar-initial rounded\"><i class=\"icon-base ti tabler-circle-check icon-28px text-heading\"></i></span>\n                        </span>\n                    </div>\n                    <hr class=\"d-none d-sm-block d-lg-none\" />\n                </div>\n                <div class=\"col-sm-6 col-lg-3\">\n                    <div class=\"d-flex justify-content-between align-items-start border-end pb-4 pb-sm-0 card-widget-3\">\n                        <div>\n                            <p class=\"mb-1\">Draft / Scheduled</p>\n                            <h4 class=\"mb-1\" id=\"products-draft-count\">0</h4>\n                            <p class=\"mb-0\">Not yet published</p>\n                        </div>\n                        <span class=\"avatar p-2 me-sm-6\">\n                            <span class=\"avatar-initial rounded\"><i class=\"icon-base ti tabler-clock icon-28px text-heading\"></i></span>\n                        </span>\n                    </div>\n                </div>\n                <div class=\"col-sm-6 col-lg-3\">\n                    <div class=\"d-flex justify-content-between align-items-start\">\n                        <div>\n                            <p class=\"mb-1\">Out of Stock</p>\n                            <h4 class=\"mb-1\" id=\"products-out-count\">0</h4>\n                            <p class=\"mb-0\"><span class=\"badge bg-label-danger\">Needs attention</span></p>\n                        </div>\n                        <span class=\"avatar p-2\">\n                            <span class=\"avatar-initial rounded\"><i class=\"icon-base ti tabler-alert-triangle icon-28px text-heading\"></i></span>\n                        </span>\n                    </div>\n                </div>\n            </div>\n        </div>\n    </div>\n</div>\n\n<!-- Product List Table -->\n<div class=\"card\">\n    <div class=\"card-header border-bottom\">\n        <h5 class=\"card-title\">Filter</h5>\n        <div class=\"d-flex justify-content-between align-items-center row pt-4 gap-6 gap-md-0 g-md-6\">\n            <div class=\"col-md-4 product_status\"></div>\n            <div class=\"col-md-4 product_category\"></div>\n            <div class=\"col-md-4 product_stock\"></div>\n        </div>\n    </div>\n    <div class=\"card-datatable\">\n        <table class=\"datatables-products table\">\n            <thead class=\"border-top\">\n                <tr>\n                    <th></th>\n                    <th></th>\n                    <th>product</th>\n                    <th>category</th>\n                    <th>stock</th>\n                    <th>sku</th>\n                    <th>price</th>\n                    <th>qty</th>\n                    <th>status</th>\n                    <th>actions</th>\n                </tr>\n            </thead>\n        </table>\n    </div>\n</div>\n</div>\n\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<!-- Vendors JS -->\n   <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables-bootstrap5.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n  <!-- Page JS -->\n  <script>\n  const user = ";
_out += data.$sys.json(data.user);
_out += ";\n</script>\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('assets/js/app-ecommerce-product-list.js'))));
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
