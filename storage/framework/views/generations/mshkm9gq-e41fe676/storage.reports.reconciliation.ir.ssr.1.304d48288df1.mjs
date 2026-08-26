'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "storage.reports.reconciliation",
  "file": "storage/reports/reconciliation.rnv",
  "hash": "304d48288df16cc679b07ec32d5302a0a60af52804b98c90c15fc94cca426c6c",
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
_out += "<section><h2>Reconciliation report</h2><p>Pending entries: ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.report?.count)));
_out += "<!--/rv:t:0-->";
_out += "</p></section>\n";
return _out;
}
