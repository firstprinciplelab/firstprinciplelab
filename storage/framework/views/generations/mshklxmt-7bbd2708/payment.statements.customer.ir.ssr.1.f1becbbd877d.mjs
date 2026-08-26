'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "payment.statements.customer",
  "file": "payment/statements/customer.rnv",
  "hash": "f1becbbd877dfac1268120d72bd0fece94d318029cd226540aa643e9138daff3",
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
_out += "<h1>Customer payment statement</h1>";
_out += data.$sys.yield('transactions');
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
