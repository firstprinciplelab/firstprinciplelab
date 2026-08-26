'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "app-invoice-list-original",
  "file": "app-invoice-list-original.rnv",
  "hash": "8254499b2653b4ffef364a9f47cb58514b1f0b9d473b5b806fba2d313b008669",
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
_out += "\nInvoice List\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " data-rn-head />\n\n   <link rel=\"stylesheet\"";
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
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div class=\"card mb-6\">\n    <div class=\"card-widget-separator-wrapper\">\n        <div class=\"card-body card-widget-separator\">\n            <div class=\"row gy-4 gy-sm-1\">\n                <div class=\"col-sm-6 col-lg-3\">\n                    <div\n                        class=\"d-flex justify-content-between align-items-center card-widget-1 border-end pb-4 pb-sm-0\"\n                    >\n                        <div>\n                            <h4 class=\"mb-0\">24</h4>\n                            <p class=\"mb-0\">Clients</p>\n                        </div>\n                        <div class=\"avatar me-sm-6\">\n                            <span class=\"avatar-initial rounded bg-label-secondary text-heading\">\n                                <i class=\"icon-base ti tabler-user icon-26px\"></i>\n                            </span>\n                        </div>\n                    </div>\n                    <hr class=\"d-none d-sm-block d-lg-none me-6\" />\n                </div>\n                <div class=\"col-sm-6 col-lg-3\">\n                    <div\n                        class=\"d-flex justify-content-between align-items-center card-widget-2 border-end pb-4 pb-sm-0\"\n                    >\n                        <div>\n                            <h4 class=\"mb-0\">165</h4>\n                            <p class=\"mb-0\">Invoices</p>\n                        </div>\n                        <div class=\"avatar me-lg-6\">\n                            <span class=\"avatar-initial rounded bg-label-secondary text-heading\">\n                                <i class=\"icon-base ti tabler-file-invoice icon-26px\"></i>\n                            </span>\n                        </div>\n                    </div>\n                    <hr class=\"d-none d-sm-block d-lg-none\" />\n                </div>\n                <div class=\"col-sm-6 col-lg-3\">\n                    <div\n                        class=\"d-flex justify-content-between align-items-center border-end pb-4 pb-sm-0 card-widget-3\"\n                    >\n                        <div>\n                            <h4 class=\"mb-0\">$2.46k</h4>\n                            <p class=\"mb-0\">Paid</p>\n                        </div>\n                        <div class=\"avatar me-sm-6\">\n                            <span class=\"avatar-initial rounded bg-label-secondary text-heading\">\n                                <i class=\"icon-base ti tabler-checks icon-26px\"></i>\n                            </span>\n                        </div>\n                    </div>\n                </div>\n                <div class=\"col-sm-6 col-lg-3\">\n                    <div class=\"d-flex justify-content-between align-items-center\">\n                        <div>\n                            <h4 class=\"mb-0\">$876</h4>\n                            <p class=\"mb-0\">Unpaid</p>\n                        </div>\n                        <div class=\"avatar\">\n                            <span class=\"avatar-initial rounded bg-label-secondary text-heading\">\n                                <i class=\"icon-base ti tabler-circle-off icon-26px\"></i>\n                            </span>\n                        </div>\n                    </div>\n                </div>\n            </div>\n        </div>\n    </div>\n</div>\n\n<!-- Invoice List Table -->\n<div class=\"card\">\n    <div class=\"card-datatable table-responsive\">\n        <table class=\"invoice-list-table table border-top\">\n            <thead>\n                <tr>\n                    <th></th>\n                    <th></th>\n                    <th>#</th>\n                    <th>Status</th>\n                    <th>Client</th>\n                    <th>Total</th>\n                    <th class=\"text-truncate\">Issued Date</th>\n                    <th>Balance</th>\n                    <th>Invoice Status</th>\n                    <th class=\"cell-fit\">Action</th>\n                </tr>\n            </thead>\n        </table>\n    </div>\n</div>\n\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<!-- Vendors JS -->\n <!-- Vendors JS -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/moment/moment.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables-bootstrap5.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n  <!-- Page JS -->\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-invoice-list.js'))));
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
