'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "storage.media.document",
  "file": "storage/media/document.rnv",
  "hash": "18b42907f61757c09686be0a0290a31a96b270be3c437ff298ea65851fa4fb21",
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
      }
    ]
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
_out += "<article><h2>";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.asset?.filename)));
_out += "<!--/rv:t:0-->";
_out += "</h2><p>";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.asset?.contentType)));
_out += "<!--/rv:t:1-->";
_out += " · ";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.asset?.size)));
_out += "<!--/rv:t:2-->";
_out += " bytes</p></article>\n";
return _out;
}
