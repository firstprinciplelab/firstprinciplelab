'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "payment.checkout.review",
  "file": "payment/checkout/review.rnv",
  "hash": "e2e7d8afc21b07190f126ed418741ce63307b1f0bdc30a83c6d5c714f5c0ee5b",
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
        "id": 0,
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
_out += "<section class=\"checkout-state\"><h1>Review payment</h1><p>Total: ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.display?.total)));
_out += "<!--/rv:t:0-->";
_out += "</p></section>\n";
return _out;
}
