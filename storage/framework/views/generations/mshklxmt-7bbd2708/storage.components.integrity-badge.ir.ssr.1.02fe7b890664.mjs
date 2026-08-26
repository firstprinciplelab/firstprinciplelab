'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "storage.components.integrity-badge",
  "file": "storage/components/integrity-badge.rnv",
  "hash": "02fe7b890664743e34c7808e692e170dd0f8cf240f1e789f73b02d53f0898a4e",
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
_out += "<span class=\"storage-integrity-badge\">";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.value ?? '')));
_out += "<!--/rv:t:0-->";
_out += "</span>\n";
return _out;
}
