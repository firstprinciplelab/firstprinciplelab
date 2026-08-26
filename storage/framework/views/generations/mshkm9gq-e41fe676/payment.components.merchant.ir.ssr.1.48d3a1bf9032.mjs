'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "payment.components.merchant",
  "file": "payment/components/merchant.rnv",
  "hash": "48d3a1bf9032aabe1c9e122102cd90291c2a204bb7f486e54f9a3c34f3b6caf7",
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
_out += "<section class=\"payment-merchant\">\n  <strong>";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.merchant?.name)));
_out += "<!--/rv:t:0-->";
_out += "</strong>\n  <span>";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.merchant?.email)));
_out += "<!--/rv:t:1-->";
_out += "</span>\n</section>\n";
return _out;
}
