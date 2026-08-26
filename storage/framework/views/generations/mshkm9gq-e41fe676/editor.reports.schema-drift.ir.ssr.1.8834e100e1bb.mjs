'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "editor.reports.schema-drift",
  "file": "editor/reports/schema-drift.rnv",
  "hash": "8834e100e1bb40eacd75162df1515011ccc9013bb758a3935098849754120d6e",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "editor::layouts.report"
  ],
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
data.$sys.setExtends('editor::layouts.report');
_out += "\n";
data.$sys.startSection('content', _out.length);
_out += "\n<h1>Editor schema drift</h1><pre>";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.report)));
_out += "<!--/rv:t:0-->";
_out += "</pre>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
