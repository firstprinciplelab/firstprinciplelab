'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "payment.receipts.refund.text",
  "file": "payment/receipts/refund/text.rnv",
  "hash": "7914429b7a45d361bfc3660c1db427fbcf4c689d9dc7c0c4844bfbad18673389",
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
      }
    ]
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
_out += "Refund receipt ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.receipt?.number)));
_out += "<!--/rv:t:0-->";
_out += "\nRefunded: ";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.display?.refunded)));
_out += "<!--/rv:t:1-->";
_out += "\nOriginal transaction: ";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.receipt?.transactionId)));
_out += "<!--/rv:t:2-->";
_out += "\n";
return _out;
}
