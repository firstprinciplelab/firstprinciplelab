'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "app-ecommerce-order-details",
  "file": "app-ecommerce-order-details.rnv",
  "hash": "a3c3e9ecb293c6100c9a0bc9953b4a29657ca1decdc7b7ae8cc1d00bf7a8883b",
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
data.$sys.startSection('title', 'Order Details | Mama Africa VIP', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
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
_out += escape(__rv_u((data.asset('vendor/libs/sweetalert2/sweetalert2.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n    id=\"order-details-page\"\n    data-order-url=\"/admin/orders/:id/details\"\n    data-receipt-url=\"/admin/orders/:id/receipt\"\n    data-void-url=\"/admin/orders/:id/void\"\n    data-list-url=\"/app-ecommerce-order-list\"\n    data-create-url=\"/app-sales-create\"\n>\n    <div id=\"order-details-alert\"></div>\n\n    <div class=\"d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-6 row-gap-4\">\n        <div class=\"d-flex flex-column justify-content-center\">\n            <div class=\"mb-1\">\n                <span class=\"h5\" id=\"order-title\">Loading order...</span>\n                <span class=\"badge bg-label-secondary me-1 ms-2\" id=\"order-payment-badge\">Payment</span>\n                <span class=\"badge bg-label-secondary\" id=\"order-status-badge\">Status</span>\n            </div>\n            <p class=\"mb-0\" id=\"order-date\">Loading...</p>\n        </div>\n        <div class=\"d-flex align-content-center flex-wrap gap-2\">\n            <a href=\"/app-ecommerce-order-list\" class=\"btn btn-label-secondary\">\n                <i class=\"icon-base ti tabler-arrow-left me-1\"></i> Orders\n            </a>\n            <a href=\"/app-sales-create\" class=\"btn btn-success\">\n                <i class=\"icon-base ti tabler-cash-register me-1\"></i> New Sale\n            </a>\n            <button type=\"button\" class=\"btn btn-primary\" id=\"print-order-receipt\">\n                <i class=\"icon-base ti tabler-printer me-1\"></i> Print Receipt\n            </button>\n            <button type=\"button\" class=\"btn btn-label-danger delete-order\">\n                <i class=\"icon-base ti tabler-ban me-1\"></i> Void Order\n            </button>\n        </div>\n    </div>\n\n    <div class=\"row\">\n        <div class=\"col-12 col-lg-8\">\n            <div class=\"card mb-6\">\n                <div class=\"card-datatable\">\n                    <table class=\"datatables-order-details table mb-0\">\n                        <thead>\n                            <tr>\n                                <th></th>\n                                <th class=\"w-50\">Products</th>\n                                <th class=\"w-25\">Price</th>\n                                <th class=\"w-25\">Qty</th>\n                                <th>Total</th>\n                            </tr>\n                        </thead>\n                    </table>\n                    <div class=\"d-flex justify-content-end align-items-center m-6 mb-2\">\n                        <div class=\"order-calculations\">\n                            <div class=\"d-flex justify-content-start mb-2\">\n                                <span class=\"w-px-100 text-heading\">Subtotal:</span>\n                                <h6 class=\"mb-0\" id=\"subtotal-value\">—</h6>\n                            </div>\n                            <div class=\"d-flex justify-content-start mb-2\">\n                                <span class=\"w-px-100 text-heading\">Discount:</span>\n                                <h6 class=\"mb-0\" id=\"discount-value\">—</h6>\n                            </div>\n                            <div class=\"d-flex justify-content-start mb-2\">\n                                <span class=\"w-px-100 text-heading\">Tax:</span>\n                                <h6 class=\"mb-0\" id=\"tax-value\">—</h6>\n                            </div>\n                            <div class=\"d-flex justify-content-start mb-2\">\n                                <span class=\"w-px-100 text-heading\">Paid:</span>\n                                <h6 class=\"mb-0\" id=\"paid-value\">—</h6>\n                            </div>\n                            <div class=\"d-flex justify-content-start mb-2\">\n                                <span class=\"w-px-100 text-heading\">Balance:</span>\n                                <h6 class=\"mb-0\" id=\"balance-value\">—</h6>\n                            </div>\n                            <div class=\"d-flex justify-content-start\">\n                                <h6 class=\"w-px-100 mb-0\">Total:</h6>\n                                <h6 class=\"mb-0\" id=\"total-value\">—</h6>\n                            </div>\n                        </div>\n                    </div>\n                </div>\n            </div>\n\n            <div class=\"card mb-6\">\n                <div class=\"card-header\">\n                    <h5 class=\"card-title m-0\">Order activity</h5>\n                </div>\n                <div class=\"card-body pt-1\">\n                    <ul class=\"timeline pb-0 mb-0\" id=\"order-timeline\">\n                        <li class=\"timeline-item timeline-item-transparent border-transparent pb-0\">\n                            <span class=\"timeline-point timeline-point-secondary\"></span>\n                            <div class=\"timeline-event pb-0\">\n                                <div class=\"timeline-header\">\n                                    <h6 class=\"mb-0\">Loading activity...</h6>\n                                </div>\n                                <p class=\"mt-1 mb-0\">Please wait.</p>\n                            </div>\n                        </li>\n                    </ul>\n                </div>\n            </div>\n        </div>\n\n        <div class=\"col-12 col-lg-4\">\n            <div class=\"card mb-6\">\n                <div class=\"card-header\">\n                    <h5 class=\"card-title m-0\">Customer details</h5>\n                </div>\n                <div class=\"card-body\">\n                    <div class=\"d-flex justify-content-start align-items-center mb-6\">\n                        <div class=\"avatar me-3\">\n                            <span class=\"avatar-initial rounded-circle bg-label-primary\" id=\"customer-avatar-initials\">WC</span>\n                        </div>\n                        <div class=\"d-flex flex-column\">\n                            <h6 class=\"mb-0\" id=\"customer-name\">Walk-in customer</h6>\n                            <span id=\"customer-id\">Walk-in sale</span>\n                        </div>\n                    </div>\n                    <div class=\"d-flex justify-content-start align-items-center mb-6\">\n                        <span class=\"avatar rounded-circle bg-label-success me-3 d-flex align-items-center justify-content-center\">\n                            <i class=\"icon-base ti tabler-shopping-cart icon-lg\"></i>\n                        </span>\n                        <h6 class=\"text-nowrap mb-0\" id=\"customer-orders\">0 items</h6>\n                    </div>\n                    <div class=\"d-flex justify-content-between\">\n                        <h6 class=\"mb-1\">Contact info</h6>\n                    </div>\n                    <p class=\"mb-0\">Mobile: <span id=\"customer-phone\">Not provided</span></p>\n                </div>\n            </div>\n\n            <div class=\"card mb-6\">\n                <div class=\"card-header\">\n                    <h5 class=\"card-title m-0\">Employee / table</h5>\n                </div>\n                <div class=\"card-body\">\n                    <p class=\"mb-2\"><span class=\"text-heading\">Employee:</span> <span id=\"employee-name\">Employee</span></p>\n                    <p class=\"mb-0\"><span class=\"text-heading\">Table:</span> <span id=\"table-number\">Counter / Walk-in</span></p>\n                </div>\n            </div>\n\n            <div class=\"card mb-6\">\n                <div class=\"card-header\">\n                    <h5 class=\"card-title m-0\">Payment</h5>\n                </div>\n                <div class=\"card-body\">\n                    <p class=\"mb-2\"><span class=\"text-heading\">Method:</span> <span id=\"payment-method\">Cash</span></p>\n                    <p class=\"mb-0\"><span class=\"text-heading\">Type:</span> <span id=\"payment-type\">Paid in full</span></p>\n                </div>\n            </div>\n\n            <div class=\"card mb-6\">\n                <div class=\"card-header\">\n                    <h5 class=\"card-title m-0\">Notes</h5>\n                </div>\n                <div class=\"card-body\">\n                    <p class=\"mb-0\" id=\"order-notes\">No notes recorded.</p>\n                </div>\n            </div>\n        </div>\n    </div>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables-bootstrap5.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/sweetalert2/sweetalert2.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-ecommerce-order-details.js?v=rawnode-order-details-2'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
