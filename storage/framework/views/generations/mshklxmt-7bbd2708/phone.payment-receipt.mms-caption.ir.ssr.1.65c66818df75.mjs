'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "phone.payment-receipt.mms-caption",
  "file": "phone/payment-receipt/mms-caption.rnv",
  "hash": "65c66818df757a716a9988d8ab99040cb12614add4fa2ef73e0f1069dc009bd1",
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
_out += "Payment Receipt — ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.message ?? 'Open the attached media for details.')));
_out += "<!--/rv:t:0-->";
_out += "\n";
return _out;
}
