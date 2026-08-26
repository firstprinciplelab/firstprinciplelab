'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "payment.operations.reconciliation",
  "file": "payment/operations/reconciliation.rnv",
  "hash": "c1dd274133ec975919acb1c56a9d86485dfc9c25eec49cecf68703b194b63265",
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
_out += "<h1>Reconciliation plan</h1>";
_out += data.$sys.yield('findings');
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
