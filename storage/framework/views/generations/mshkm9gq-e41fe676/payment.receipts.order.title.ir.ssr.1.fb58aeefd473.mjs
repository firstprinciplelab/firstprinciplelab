'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "payment.receipts.order.title",
  "file": "payment/receipts/order/title.rnv",
  "hash": "fb58aeefd4738d2c76c93075d5b1379a64b3aae93de5e34a14d260e990a7d215",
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
_out += "Receipt ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.receipt?.number)));
_out += "<!--/rv:t:0-->";
_out += "\n";
return _out;
}
