'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "editor.layouts.studio",
  "file": "editor/layouts/studio.rnv",
  "hash": "d9f27198950dbd0d9f03f66122fe779488fe3339a38b4b9838d70c80e71e4146",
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
_out += "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.title ?? 'RawNode Editor Studio')));
_out += "<!--/rv:t:0-->";
_out += "</title></head><body><main>";
_out += "<!--rv:h:1-->";
_out += __rv_raw(__rv_u((data.content)), "html");
_out += "<!--/rv:h:1-->";
_out += "</main></body></html>\n";
return _out;
}
