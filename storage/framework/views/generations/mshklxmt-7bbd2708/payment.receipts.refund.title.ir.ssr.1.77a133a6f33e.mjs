'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "payment.receipts.refund.title",
  "file": "payment/receipts/refund/title.rnv",
  "hash": "77a133a6f33e5c1f044ec27eddf3bdd509a43b95468bb7d141800df4e1d5a9db",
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
_out += "Refund receipt ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.receipt?.number)));
_out += "<!--/rv:t:0-->";
_out += "\n";
return _out;
}
