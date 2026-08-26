'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "live.app-sales-create",
  "file": "live/app-sales-create.rnv",
  "hash": "c2599d84defee1effde4093ec3e2cfe32cf51fc49caf97e4217e5e3c3bdb6d38",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [],
  "compilerMeta": {
    "compiler": "ir",
    "target": "ssr",
    "hydrate": true,
    "bindings": [
      {
        "id": 1,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 2,
        "kind": "t",
        "mode": "raw",
        "ctx": 0
      },
      {
        "id": 3,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 8,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 10,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 11,
        "kind": "t",
        "mode": "raw",
        "ctx": 0
      },
      {
        "id": 12,
        "kind": "t",
        "mode": "raw",
        "ctx": 0
      },
      {
        "id": 15,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 17,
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
_out += "<div class=\"rn-pos-live\" data-live-pos=\"app-sales-create\">\n  <style>\n    .rn-pos-live .rn-pos-card {\n      border: 1px solid rgba(255,255,255,.08);\n      box-shadow: 0 .75rem 1.5rem rgba(0,0,0,.12);\n    }\n    .rn-pos-live .rn-pos-summary {\n      top: 90px;\n    }\n    .rn-pos-live .rn-pos-table td,\n    .rn-pos-live .rn-pos-table th {\n      vertical-align: middle;\n    }\n    .rn-pos-live .rn-live-hint {\n      display: inline-flex;\n      align-items: center;\n      gap: .35rem;\n      font-size: .8125rem;\n      color: var(--bs-secondary-color);\n    }\n    .rn-pos-live .rn-live-dot {\n      width: .5rem;\n      height: .5rem;\n      border-radius: 999px;\n      background: var(--bs-success);\n      box-shadow: 0 0 0 .25rem rgba(var(--bs-success-rgb), .12);\n    }\n    .rn-pos-live[aria-busy=\"true\"] {\n      opacity: .72;\n    }\n  </style>\n\n  ";
if (data.alertMessage) {
_out += "\n  <div";
_out += " class=\"";
_out += "alert alert-";
_out += escape(__rv_u((data.alertType || 'info')));
_out += " mb-4";
_out += "\"";
_out += " role=\"alert\">\n    ";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.alertMessage)));
_out += "<!--/rv:t:1-->";
_out += "\n  </div>\n  ";
}
_out += "\n\n  <div class=\"row\">\n    <div class=\"col-12 col-xl-8\">\n      <div class=\"card rn-pos-card mb-6\">\n        <div class=\"card-header d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-3\">\n          <div>\n            <h5 class=\"mb-0\">Order items</h5>\n            <small class=\"text-muted\">Live draft. Prices and stock are still verified server-side when recording the sale.</small>\n          </div>\n          <div class=\"d-flex align-items-center gap-2\">\n            <span class=\"rn-live-hint\"><span class=\"rn-live-dot\"></span> Live</span>\n            <button type=\"button\" class=\"btn btn-sm btn-label-secondary\" rn:click=\"reloadProducts\">\n              <i class=\"icon-base ti tabler-refresh me-1\"></i> Refresh\n            </button>\n            <button type=\"button\" class=\"btn btn-sm btn-primary\" rn:click=\"addLine\">\n              <i class=\"icon-base ti tabler-plus me-1\"></i> Add Item\n            </button>\n          </div>\n        </div>\n        <div class=\"card-body\">\n          <div class=\"table-responsive\">\n            <table class=\"table align-middle rn-pos-table\" id=\"live-pos-lines-table\">\n              <thead>\n                <tr>\n                  <th style=\"min-width: 300px;\">Product</th>\n                  <th class=\"text-end text-nowrap\">Unit price</th>\n                  <th style=\"width: 140px;\">Qty</th>\n                  <th class=\"text-end text-nowrap\">Line total</th>\n                  <th></th>\n                </tr>\n              </thead>\n              <tbody>\n                ";
_out += "<!--rv:h:2-->";
_out += __rv_raw(__rv_u((data.linesHtml || '')), "html");
_out += "<!--/rv:h:2-->";
_out += "\n              </tbody>\n            </table>\n          </div>\n          <div class=\"d-flex justify-content-between align-items-center mt-4\">\n            <small class=\"text-muted\">";
_out += "<!--rv:t:3-->";
_out += escape(__rv_u((data.summaryNote)));
_out += "<!--/rv:t:3-->";
_out += "</small>\n            <button type=\"button\" class=\"btn btn-sm btn-label-danger\" rn:click=\"clearDraft\">\n              Clear draft\n            </button>\n          </div>\n        </div>\n      </div>\n\n      <div class=\"card rn-pos-card mb-6\">\n        <div class=\"card-header\">\n          <h5 class=\"mb-0\">Customer / table details</h5>\n        </div>\n        <div class=\"card-body\">\n          <div class=\"row g-4\">\n            <div class=\"col-md-6\">\n              <label class=\"form-label\" for=\"live-pos-customer-name\">Customer name (optional)</label>\n              <input id=\"live-pos-customer-name\" class=\"form-control\" type=\"text\" placeholder=\"Walk-in customer\"";
_out += " value=\"";
_out += escape(__rv_u((data.customer_name)));
_out += "\"";
_out += " rn:model.lazy=\"customer_name\" />\n            </div>\n            <div class=\"col-md-6\">\n              <label class=\"form-label\" for=\"live-pos-customer-phone\">Phone (optional)</label>\n              <input id=\"live-pos-customer-phone\" class=\"form-control\" type=\"text\" placeholder=\"+250 ...\"";
_out += " value=\"";
_out += escape(__rv_u((data.customer_phone)));
_out += "\"";
_out += " rn:model.lazy=\"customer_phone\" />\n            </div>\n            <div class=\"col-md-4\">\n              <label class=\"form-label\" for=\"live-pos-table-number\">Table / seat</label>\n              <input id=\"live-pos-table-number\" class=\"form-control\" type=\"text\" placeholder=\"Table 4\"";
_out += " value=\"";
_out += escape(__rv_u((data.table_number)));
_out += "\"";
_out += " rn:model.lazy=\"table_number\" />\n            </div>\n            <div class=\"col-md-8\">\n              <label class=\"form-label\" for=\"live-pos-notes\">Notes</label>\n              <input id=\"live-pos-notes\" class=\"form-control\" type=\"text\" placeholder=\"Optional notes for this sale\"";
_out += " value=\"";
_out += escape(__rv_u((data.notes)));
_out += "\"";
_out += " rn:model.lazy=\"notes\" />\n            </div>\n          </div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-12 col-xl-4\">\n      <div class=\"card rn-pos-card rn-pos-summary sticky-top\">\n        <div class=\"card-header\">\n          <h5 class=\"mb-0\">Payment summary</h5>\n        </div>\n        <div class=\"card-body\">\n          <div class=\"d-flex justify-content-between mb-2\">\n            <span>Subtotal</span>\n            <strong>";
_out += "<!--rv:t:8-->";
_out += escape(__rv_u((data.subtotalDisplay)));
_out += "<!--/rv:t:8-->";
_out += "</strong>\n          </div>\n          <div class=\"mb-4\">\n            <label class=\"form-label\" for=\"live-pos-discount\">Discount</label>\n            <input id=\"live-pos-discount\" class=\"form-control\" type=\"number\" min=\"0\" step=\"1\"";
_out += " value=\"";
_out += escape(__rv_u((data.discount_amount)));
_out += "\"";
_out += " rn:model.lazy=\"discount_amount\" />\n          </div>\n          <div class=\"d-flex justify-content-between border-top pt-4 mb-4\">\n            <span class=\"fw-medium\">Total</span>\n            <h4 class=\"mb-0\">";
_out += "<!--rv:t:10-->";
_out += escape(__rv_u((data.totalDisplay)));
_out += "<!--/rv:t:10-->";
_out += "</h4>\n          </div>\n\n          <div class=\"mb-4\">\n            <label class=\"form-label\" for=\"live-pos-payment-type\">Payment</label>\n            <select id=\"live-pos-payment-type\" class=\"form-select\" rn:model.lazy=\"payment_type\">\n              ";
_out += "<!--rv:h:11-->";
_out += __rv_raw(__rv_u((data.paymentTypeOptionsHtml || '')), "html");
_out += "<!--/rv:h:11-->";
_out += "\n            </select>\n          </div>\n\n          <div class=\"mb-4\">\n            <label class=\"form-label\" for=\"live-pos-payment-method\">Payment method</label>\n            <select id=\"live-pos-payment-method\" class=\"form-select\" rn:model.lazy=\"payment_method\">\n              ";
_out += "<!--rv:h:12-->";
_out += __rv_raw(__rv_u((data.paymentMethodOptionsHtml || '')), "html");
_out += "<!--/rv:h:12-->";
_out += "\n            </select>\n          </div>\n\n          <div class=\"mb-4\">\n            <label class=\"form-label\" for=\"live-pos-amount-paid\">Amount paid</label>\n            <input id=\"live-pos-amount-paid\" class=\"form-control\" type=\"number\" min=\"0\" step=\"1\"";
_out += " value=\"";
_out += escape(__rv_u((data.amount_paid)));
_out += "\"";
_out += " ";
_out += escape(__rv_u((data.amountPaidReadonly)));
_out += " rn:model.lazy=\"amount_paid\" />\n          </div>\n\n          <div class=\"d-flex justify-content-between mb-4\">\n            <span>Balance due</span>\n            <strong>";
_out += "<!--rv:t:15-->";
_out += escape(__rv_u((data.balanceDueDisplay)));
_out += "<!--/rv:t:15-->";
_out += "</strong>\n          </div>\n\n          <button type=\"button\" class=\"btn btn-primary d-grid w-100\" rn:click=\"placeOrder\">\n            <i class=\"icon-base ti tabler-receipt me-1\"></i> Record sale\n          </button>\n\n          ";
if (data.lastOrderNumber) {
_out += "\n          <a class=\"btn btn-label-success d-grid w-100 mt-3\"";
_out += " href=\"";
_out += "/app-ecommerce-order-list?created=";
_out += escape(__rv_u((data.lastOrderId)));
_out += "\"";
_out += ">\n            View last order ";
_out += "<!--rv:t:17-->";
_out += escape(__rv_u((data.lastOrderNumber)));
_out += "<!--/rv:t:17-->";
_out += "\n          </a>\n          ";
}
_out += "\n        </div>\n      </div>\n    </div>\n  </div>\n</div>\n";
return _out;
}
