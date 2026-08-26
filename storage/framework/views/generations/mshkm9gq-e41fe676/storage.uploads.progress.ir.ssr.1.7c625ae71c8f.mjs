'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "storage.uploads.progress",
  "file": "storage/uploads/progress.rnv",
  "hash": "7c625ae71c8fe2628bd712bff02ede4866ef69cb19ae556d62dd32e80d680c30",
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
      },
      {
        "id": 2,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 3,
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
_out += "<section><h2>Upload ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.session?.id)));
_out += "<!--/rv:t:0-->";
_out += "</h2><p>Status: ";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.session?.status)));
_out += "<!--/rv:t:1-->";
_out += "</p><p>Bytes: ";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.session.receivedBytes ?? 0)));
_out += "<!--/rv:t:2-->";
_out += " / ";
_out += "<!--rv:t:3-->";
_out += escape(__rv_u((data.session.expectedBytes ?? 'unknown')));
_out += "<!--/rv:t:3-->";
_out += "</p></section>\n";
return _out;
}
