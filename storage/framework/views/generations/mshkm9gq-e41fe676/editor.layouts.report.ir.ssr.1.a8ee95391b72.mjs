'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "editor.layouts.report",
  "file": "editor/layouts/report.rnv",
  "hash": "a8ee95391b7204596bedcb35c0826ae901ffb3de709854a2c010feb7a802de06",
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
        "mode": "raw",
        "ctx": 0
      }
    ]
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
_out += "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.title ?? 'Editor report')));
_out += "<!--/rv:t:0-->";
_out += "</title></head><body><main>";
_out += "<!--rv:h:1-->";
_out += __rv_raw(__rv_u((data.content)), "html");
_out += "<!--/rv:h:1-->";
_out += "</main></body></html>\n";
return _out;
}
