'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "app-ecommerce-product-list copy 2",
  "file": "app-ecommerce-product-list copy 2.rnv",
  "hash": "7e575b74f23619e2a4d7d1487b649615a48ba07266ed3219e036377fa2233f5f",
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
data.$sys.startSection('title', 'Product List | Mama Africa VIP', _out.length);
_out += "\n Product List\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n    <!-- Vendors CSS -->\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " />\n\n    <!-- endbuild -->\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables.bootstrap5.css'))));
_out += "\"";
_out += " />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-responsive-bs5/responsive.bootstrap5.css'))));
_out += "\"";
_out += " />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-buttons-bs5/buttons.bootstrap5.css'))));
_out += "\"";
_out += " />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.css'))));
_out += "\"";
_out += " />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n\n<!-- Product List Widget -->\n<div class=\"card mb-6\">\n    <div class=\"card-widget-separator-wrapper\">\n        <div class=\"card-body card-widget-separator\">\n            <div class=\"row gy-4 gy-sm-1\">\n                <div class=\"col-sm-6 col-lg-3\">\n                    <div class=\"d-flex justify-content-between align-items-start card-widget-1 border-end pb-4 pb-sm-0\">\n                        <div>\n                            <p class=\"mb-1\">In-store Sales</p>\n                            <h4 class=\"mb-1\">$5,345.43</h4>\n                            <p class=\"mb-0\">\n                                <span class=\"me-2\">5k orders</span><span class=\"badge bg-label-success\">+5.7%</span>\n                            </p>\n                        </div>\n                        <span class=\"avatar me-sm-6\">\n                            <span class=\"avatar-initial rounded\"\n                                ><i class=\"icon-base ti tabler-smart-home icon-28px text-heading\"></i\n                            ></span>\n                        </span>\n                    </div>\n                    <hr class=\"d-none d-sm-block d-lg-none me-6\" />\n                </div>\n                <div class=\"col-sm-6 col-lg-3\">\n                    <div class=\"d-flex justify-content-between align-items-start card-widget-2 border-end pb-4 pb-sm-0\">\n                        <div>\n                            <p class=\"mb-1\">Website Sales</p>\n                            <h4 class=\"mb-1\">$674,347.12</h4>\n                            <p class=\"mb-0\">\n                                <span class=\"me-2\">21k orders</span><span class=\"badge bg-label-success\">+12.4%</span>\n                            </p>\n                        </div>\n                        <span class=\"avatar p-2 me-lg-6\">\n                            <span class=\"avatar-initial rounded\"\n                                ><i class=\"icon-base ti tabler-device-laptop icon-28px text-heading\"></i\n                            ></span>\n                        </span>\n                    </div>\n                    <hr class=\"d-none d-sm-block d-lg-none\" />\n                </div>\n                <div class=\"col-sm-6 col-lg-3\">\n                    <div class=\"d-flex justify-content-between align-items-start border-end pb-4 pb-sm-0 card-widget-3\">\n                        <div>\n                            <p class=\"mb-1\">Discount</p>\n                            <h4 class=\"mb-1\">$14,235.12</h4>\n                            <p class=\"mb-0\">6k orders</p>\n                        </div>\n                        <span class=\"avatar p-2 me-sm-6\">\n                            <span class=\"avatar-initial rounded\"\n                                ><i class=\"icon-base ti tabler-gift icon-28px text-heading\"></i\n                            ></span>\n                        </span>\n                    </div>\n                </div>\n                <div class=\"col-sm-6 col-lg-3\">\n                    <div class=\"d-flex justify-content-between align-items-start\">\n                        <div>\n                            <p class=\"mb-1\">Affiliate</p>\n                            <h4 class=\"mb-1\">$8,345.23</h4>\n                            <p class=\"mb-0\">\n                                <span class=\"me-2\">150 orders</span><span class=\"badge bg-label-danger\">-3.5%</span>\n                            </p>\n                        </div>\n                        <span class=\"avatar p-2\">\n                            <span class=\"avatar-initial rounded\"\n                                ><i class=\"icon-base ti tabler-wallet icon-28px text-heading\"></i\n                            ></span>\n                        </span>\n                    </div>\n                </div>\n            </div>\n        </div>\n    </div>\n</div>\n\n<!-- Product List Table -->\n<div class=\"card\">\n    <div class=\"card-header border-bottom\">\n        <h5 class=\"card-title\">Filter</h5>\n        <div class=\"d-flex justify-content-between align-items-center row pt-4 gap-6 gap-md-0 g-md-6\">\n            <div class=\"col-md-4 product_status\"></div>\n            <div class=\"col-md-4 product_category\"></div>\n            <div class=\"col-md-4 product_stock\"></div>\n        </div>\n    </div>\n    <div class=\"card-datatable\">\n        <table class=\"datatables-products table\">\n            <thead class=\"border-top\">\n                <tr>\n                    <th></th>\n                    <th></th>\n                    <th>product</th>\n                    <th>category</th>\n                    <th>stock</th>\n                    <th>sku</th>\n                    <th>price</th>\n                    <th>qty</th>\n                    <th>status</th>\n                    <th>actions</th>\n                </tr>\n            </thead>\n        </table>\n    </div>\n</div>\n\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n  <!-- Vendors JS -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables-bootstrap5.js'))));
_out += "\"";
_out += "></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.js'))));
_out += "\"";
_out += "></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('assets/js/app-ecommerce-product-list.js'))));
_out += "\"";
_out += "></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
