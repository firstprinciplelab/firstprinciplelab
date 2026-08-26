'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "payment.checkout.action-required",
  "file": "payment/checkout/action-required.rnv",
  "hash": "423c829b2160b6ecba496cfd7843af01f5f0c75c1cf56f5c0d286f74a4bb96a2",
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
_out += "<section class=\"checkout-state\"><h1>Additional verification required</h1><p>Continue with the payment provider.</p></section>\n";
return _out;
}
