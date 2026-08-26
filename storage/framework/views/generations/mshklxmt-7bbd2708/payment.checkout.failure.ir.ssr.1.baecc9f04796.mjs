'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "payment.checkout.failure",
  "file": "payment/checkout/failure.rnv",
  "hash": "baecc9f047968258635716e4d6948d36616aba568d156cd0eaabbcda6a5c64cf",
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
_out += "<section class=\"checkout-state\"><h1>Payment was not completed</h1><p>";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.message)));
_out += "<!--/rv:t:0-->";
_out += "</p></section>\n";
return _out;
}
