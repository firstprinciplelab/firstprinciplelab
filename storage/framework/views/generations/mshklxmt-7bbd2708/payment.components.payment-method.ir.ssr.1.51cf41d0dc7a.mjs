'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "payment.components.payment-method",
  "file": "payment/components/payment-method.rnv",
  "hash": "51cf41d0dc7a5ddcbf7bab03c4e531f8417d41dad83c7fe30f6387501eddfd31",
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
      },
      {
        "id": 1,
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
_out += "<span class=\"payment-method\">";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.method?.brand)));
_out += "<!--/rv:t:0-->";
_out += " •••• ";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.method?.last4)));
_out += "<!--/rv:t:1-->";
_out += "</span>\n";
return _out;
}
