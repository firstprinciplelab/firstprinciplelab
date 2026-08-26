'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "payment.operations.webhook-timeline",
  "file": "payment/operations/webhook-timeline.rnv",
  "hash": "828f0570afae3da36df3f1af63d5b5fcb00bf868418f70d1a415c310438e317f",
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
    "bindings": []
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
data.$sys.setExtends('payment::layouts.receipt');
_out += "\n";
data.$sys.startSection('content', _out.length);
_out += "<h1>Webhook timeline</h1>";
_out += data.$sys.yield('events');
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
