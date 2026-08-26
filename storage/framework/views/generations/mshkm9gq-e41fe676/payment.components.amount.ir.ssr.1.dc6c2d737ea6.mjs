'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "payment.components.amount",
  "file": "payment/components/amount.rnv",
  "hash": "dc6c2d737ea6b171f6edda40d68b447de60efee07d3d25fb1d2ac261676f5e13",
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
      }
    ]
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
_out += "<span class=\"payment-amount\"";
_out += " data-currency=\"";
_out += escape(__rv_u((data.currency)));
_out += "\"";
_out += ">";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.display)));
_out += "<!--/rv:t:1-->";
_out += "</span>\n";
return _out;
}
