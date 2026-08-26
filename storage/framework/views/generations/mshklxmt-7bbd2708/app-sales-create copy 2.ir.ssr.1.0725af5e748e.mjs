'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "app-sales-create copy 2",
  "file": "app-sales-create copy 2.rnv",
  "hash": "0725af5e748e2946d6f36922be914505243738b14aca1cf33a6fbe0dd4fe9df9",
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
_out += "\nSell / Place Order\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.css'))));
_out += "\"";
_out += " data-rn-head  />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n  id=\"pos-order-page\"\n  data-products-url=\"/admin/sales/products\"\n  data-store-url=\"/admin/orders\"\n  data-orders-url=\"/app-ecommerce-order-list\"\n>\n  <div class=\"d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-6 row-gap-4\">\n    <div>\n      <h4 class=\"mb-1\">Sell / Place Order</h4>\n      <p class=\"mb-0\">Record a product sale, calculate totals, and update inventory.</p>\n    </div>\n    ";
if (await data.__view_hasAnyRole(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), 'admin|super-admin')) {
_out += "\n    <div class=\"d-flex gap-3\">\n      <a href=\"/app-ecommerce-product-list\" class=\"btn btn-label-secondary\">\n        <i class=\"icon-base ti tabler-packages me-1\"></i> Products\n      </a>\n      <a href=\"/app-ecommerce-order-list\" class=\"btn btn-label-primary\">\n        <i class=\"icon-base ti tabler-list-details me-1\"></i> Orders\n      </a>\n    </div>\n    ";
}
_out += "\n  </div>\n\n  <div id=\"pos-order-alert\"></div>\n\n  <div class=\"row\">\n    <div class=\"col-12 col-xl-8\">\n      <div class=\"card mb-6\">\n        <div class=\"card-header d-flex justify-content-between align-items-center\">\n          <div>\n            <h5 class=\"mb-0\">Order items</h5>\n            <small class=\"text-muted\">Select products and quantities. Prices are calculated from the database.</small>\n          </div>\n          <button type=\"button\" class=\"btn btn-sm btn-primary\" id=\"pos-add-line\">\n            <i class=\"icon-base ti tabler-plus me-1\"></i> Add Item\n          </button>\n        </div>\n        <div class=\"card-body\">\n          <div class=\"table-responsive\">\n            <table class=\"table align-middle\" id=\"pos-lines-table\">\n              <thead>\n                <tr>\n                  <th style=\"min-width: 260px;\">Product</th>\n                  <th class=\"text-end\">Unit price</th>\n                  <th style=\"width: 130px;\">Qty</th>\n                  <th class=\"text-end\">Line total</th>\n                  <th></th>\n                </tr>\n              </thead>\n              <tbody id=\"pos-lines-body\"></tbody>\n            </table>\n          </div>\n        </div>\n      </div>\n\n      <div class=\"card mb-6\">\n        <div class=\"card-header\">\n          <h5 class=\"mb-0\">Customer / table details</h5>\n        </div>\n        <div class=\"card-body\">\n          <div class=\"row g-4\">\n            <div class=\"col-md-6\">\n              <label class=\"form-label\" for=\"pos-customer-name\">Customer name (optional)</label>\n              <input id=\"pos-customer-name\" class=\"form-control\" type=\"text\" placeholder=\"Walk-in customer\" />\n            </div>\n            <div class=\"col-md-6\">\n              <label class=\"form-label\" for=\"pos-customer-phone\">Phone (optional)</label>\n              <input id=\"pos-customer-phone\" class=\"form-control\" type=\"text\" placeholder=\"+250 ...\" />\n            </div>\n            <div class=\"col-md-4\">\n              <label class=\"form-label\" for=\"pos-table-number\">Table / seat</label>\n              <input id=\"pos-table-number\" class=\"form-control\" type=\"text\" placeholder=\"Table 4\" />\n            </div>\n            <div class=\"col-md-8\">\n              <label class=\"form-label\" for=\"pos-notes\">Notes</label>\n              <input id=\"pos-notes\" class=\"form-control\" type=\"text\" placeholder=\"Optional notes for this sale\" />\n            </div>\n          </div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-12 col-xl-4\">\n      <div class=\"card sticky-top\" style=\"top: 90px;\">\n        <div class=\"card-header\">\n          <h5 class=\"mb-0\">Payment summary</h5>\n        </div>\n        <div class=\"card-body\">\n          <div class=\"d-flex justify-content-between mb-2\">\n            <span>Subtotal</span>\n            <strong id=\"pos-subtotal\">RWF 0</strong>\n          </div>\n          <div class=\"mb-4\">\n            <label class=\"form-label\" for=\"pos-discount\">Discount</label>\n            <input id=\"pos-discount\" class=\"form-control\" type=\"number\" min=\"0\" step=\"1\" value=\"0\" />\n          </div>\n          <div class=\"d-flex justify-content-between border-top pt-4 mb-4\">\n            <span class=\"fw-medium\">Total</span>\n            <h4 class=\"mb-0\" id=\"pos-total\">RWF 0</h4>\n          </div>\n\n          <div class=\"mb-4\">\n            <label class=\"form-label\" for=\"pos-payment-type\">Payment</label>\n            <select id=\"pos-payment-type\" class=\"form-select\">\n              <option value=\"paid_in_full\" selected>Pay in full</option>\n              <option value=\"partial\">Partial payment</option>\n              <option value=\"unpaid\">Unpaid / credit</option>\n            </select>\n          </div>\n\n          <div class=\"mb-4\">\n            <label class=\"form-label\" for=\"pos-payment-method\">Payment method</label>\n            <select id=\"pos-payment-method\" class=\"form-select\">\n              <option value=\"cash\" selected>Cash</option>\n              <option value=\"momo\">Mobile Money</option>\n              <option value=\"card\">Card</option>\n              <option value=\"bank\">Bank transfer</option>\n              <option value=\"other\">Other</option>\n            </select>\n          </div>\n\n          <div class=\"mb-4\">\n            <label class=\"form-label\" for=\"pos-amount-paid\">Amount paid</label>\n            <input id=\"pos-amount-paid\" class=\"form-control\" type=\"number\" min=\"0\" step=\"1\" value=\"0\" readonly />\n          </div>\n\n          <div class=\"d-flex justify-content-between mb-4\">\n            <span>Balance due</span>\n            <strong id=\"pos-balance-due\">RWF 0</strong>\n          </div>\n\n          <button type=\"button\" class=\"btn btn-primary d-grid w-100\" id=\"pos-submit-order\">\n            <i class=\"icon-base ti tabler-receipt me-1\"></i> Record sale\n          </button>\n        </div>\n      </div>\n    </div>\n  </div>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<!-- Vendors JS -->\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n  <!-- Page JS -->\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('assets/js/app-sales-create.js?v=1'))));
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
