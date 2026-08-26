'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "payment.checkout.success",
  "file": "payment/checkout/success.rnv",
  "hash": "c0a183678ba458b061ad38195ed91f6682615df2ab4fb4e1aa4f6d91a1983033",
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
_out += "<section class=\"checkout-state\"><h1>Payment complete</h1><p>Receipt ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.receipt?.number)));
_out += "<!--/rv:t:0-->";
_out += "</p></section>\n";
return _out;
}
