'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "app-ecommerce-order-list copy 2",
  "file": "app-ecommerce-order-list copy 2.rnv",
  "hash": "1a23e47e71303fda5e337b4ad9b7f7226f5ad15375bc8c5f2d762073a9a574a7",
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
data.$sys.startSection('title', 'Dashboard - eCommerce Dashboard | Mama Africa VIP', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n <link rel=\"stylesheet\"";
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
_out += " />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<!-- Order List Widget -->\n\n<div class=\"card mb-6\">\n    <div class=\"card-widget-separator-wrapper\">\n        <div class=\"card-body card-widget-separator\">\n            <div class=\"row gy-4 gy-sm-1\">\n                <div class=\"col-sm-6 col-lg-3\">\n                    <div class=\"d-flex justify-content-between align-items-start card-widget-1 border-end pb-4 pb-sm-0\">\n                        <div>\n                            <h4 class=\"mb-0\">56</h4>\n                            <p class=\"mb-0\">Pending Payment</p>\n                        </div>\n                        <span class=\"avatar me-sm-6\">\n                            <span class=\"avatar-initial bg-label-secondary rounded text-heading\">\n                                <i class=\"icon-base ti tabler-calendar-stats icon-26px text-heading\"></i>\n                            </span>\n                        </span>\n                    </div>\n                    <hr class=\"d-none d-sm-block d-lg-none me-6\" />\n                </div>\n                <div class=\"col-sm-6 col-lg-3\">\n                    <div class=\"d-flex justify-content-between align-items-start card-widget-2 border-end pb-4 pb-sm-0\">\n                        <div>\n                            <h4 class=\"mb-0\">12,689</h4>\n                            <p class=\"mb-0\">Completed</p>\n                        </div>\n                        <span class=\"avatar p-2 me-lg-6\">\n                            <span class=\"avatar-initial bg-label-secondary rounded\"\n                                ><i class=\"icon-base ti tabler-checks icon-26px text-heading\"></i\n                            ></span>\n                        </span>\n                    </div>\n                    <hr class=\"d-none d-sm-block d-lg-none\" />\n                </div>\n                <div class=\"col-sm-6 col-lg-3\">\n                    <div class=\"d-flex justify-content-between align-items-start border-end pb-4 pb-sm-0 card-widget-3\">\n                        <div>\n                            <h4 class=\"mb-0\">124</h4>\n                            <p class=\"mb-0\">Refunded</p>\n                        </div>\n                        <span class=\"avatar p-2 me-sm-6\">\n                            <span class=\"avatar-initial bg-label-secondary rounded\"\n                                ><i class=\"icon-base ti tabler-wallet icon-26px text-heading\"></i\n                            ></span>\n                        </span>\n                    </div>\n                </div>\n                <div class=\"col-sm-6 col-lg-3\">\n                    <div class=\"d-flex justify-content-between align-items-start\">\n                        <div>\n                            <h4 class=\"mb-0\">32</h4>\n                            <p class=\"mb-0\">Failed</p>\n                        </div>\n                        <span class=\"avatar p-2\">\n                            <span class=\"avatar-initial bg-label-secondary rounded\"\n                                ><i class=\"icon-base ti tabler-alert-octagon icon-26px text-heading\"></i\n                            ></span>\n                        </span>\n                    </div>\n                </div>\n            </div>\n        </div>\n    </div>\n</div>\n\n<!-- Order List Table -->\n<div class=\"card\">\n    <div class=\"card-datatable table-responsive\">\n        <table class=\"datatables-order table border-top\">\n            <thead>\n                <tr>\n                    <th></th>\n                    <th></th>\n                    <th>order</th>\n                    <th>date</th>\n                    <th>customers</th>\n                    <th>payment</th>\n                    <th>status</th>\n                    <th>method</th>\n                    <th>actions</th>\n                </tr>\n            </thead>\n        </table>\n    </div>\n</div>\n\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n\n  <!-- endbuild -->\n\n    <!-- Vendors JS -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables-bootstrap5.js'))));
_out += "\"";
_out += "></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-ecommerce-order-list.js'))));
_out += "\"";
_out += "></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
