'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "payment.components.transaction-table",
  "file": "payment/components/transaction-table.rnv",
  "hash": "b6c6207debe1072683f4d6e83741566d5695e408104af63a392305f02db7e073",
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
_out += "<table class=\"payment-transactions\">\n  <thead><tr><th>Reference</th><th>Status</th><th>Amount</th></tr></thead>\n  <tbody>";
_out += data.$sys.yield('rows');
_out += "</tbody>\n</table>\n";
return _out;
}
