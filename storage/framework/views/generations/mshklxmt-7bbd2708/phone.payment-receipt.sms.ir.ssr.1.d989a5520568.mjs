'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "phone.payment-receipt.sms",
  "file": "phone/payment-receipt/sms.rnv",
  "hash": "d989a55205686fd6ea75f0a4374e389c5ef1b4f589f85e2a8fc50a013a866ba5",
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
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.merchantName)));
_out += "<!--/rv:t:0-->";
_out += " received ";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.displayAmount)));
_out += "<!--/rv:t:1-->";
_out += ". Receipt ";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.receiptNumber)));
_out += "<!--/rv:t:2-->";
_out += ": ";
_out += "<!--rv:t:3-->";
_out += escape(__rv_u((data.receiptUrl)));
_out += "<!--/rv:t:3-->";
_out += "\n";
return _out;
}
