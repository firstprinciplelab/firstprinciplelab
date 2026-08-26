'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "payment.receipts.order.text",
  "file": "payment/receipts/order/text.rnv",
  "hash": "38532a12090ab0f874bd526f12e42f7d717f6996ff279766c9248ab915e54d32",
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
      },
      {
        "id": 2,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 3,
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
_out += "\nStatus: ";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.receipt?.status)));
_out += "<!--/rv:t:1-->";
_out += "\nTotal: ";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.display?.total)));
_out += "<!--/rv:t:2-->";
_out += "\nTransaction: ";
_out += "<!--rv:t:3-->";
_out += escape(__rv_u((data.receipt?.transactionId)));
_out += "<!--/rv:t:3-->";
_out += "\n";
return _out;
}
