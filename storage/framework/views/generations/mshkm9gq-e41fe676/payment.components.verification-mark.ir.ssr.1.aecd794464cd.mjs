'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "payment.components.verification-mark",
  "file": "payment/components/verification-mark.rnv",
  "hash": "aecd794464cd1e90d9ec81f70fcb1cfcfe7a05651d9941e32b4885f395ff0e9d",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [],
  "compilerMeta": {
    "compiler": "ir",
    "target": "ssr",
    "hydrate": true,
    "bindings": []
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
_out += "<span class=\"receipt-verification\" title=\"Receipt integrity verified\">Verified</span>\n";
return _out;
}
