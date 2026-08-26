'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "storage.reports.integrity",
  "file": "storage/reports/integrity.rnv",
  "hash": "e13f03029de222529b971a4f82a09ad6b83224d76ad20e42a5545293be0cd3b6",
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
      }
    ]
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
_out += "<section><h2>Integrity report</h2><p>Checked: ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.report?.checked)));
_out += "<!--/rv:t:0-->";
_out += "</p><p>Failures: ";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.report?.failures)));
_out += "<!--/rv:t:1-->";
_out += "</p></section>\n";
return _out;
}
