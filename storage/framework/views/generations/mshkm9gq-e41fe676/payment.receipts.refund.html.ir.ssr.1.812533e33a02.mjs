'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "payment.receipts.refund.html",
  "file": "payment/receipts/refund/html.rnv",
  "hash": "812533e33a0229be5281945e096670d2c2641aab1a419fa204bfb61471468913",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "payment::layouts.receipt"
  ],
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
data.$sys.setExtends('payment::layouts.receipt');
_out += "\n";
data.$sys.startSection('content', _out.length);
_out += "\n<h1>Refund receipt</h1>\n<p>Receipt <strong>";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.receipt?.number)));
_out += "<!--/rv:t:0-->";
_out += "</strong></p>\n<p>Refunded: ";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.display?.refunded)));
_out += "<!--/rv:t:1-->";
_out += "</p>\n<p>Original transaction: ";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.receipt?.transactionId)));
_out += "<!--/rv:t:2-->";
_out += "</p>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
